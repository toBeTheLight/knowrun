#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { assert, catalog, change, check, hasFile, isTeam, local, output, read, requirement, validName } from "./store.mjs";

const usage = [
  "knowrun project list",
  "knowrun project locate --thread ID | --name NAME",
  "knowrun project init NAME --pm ID --mode team|solo --goal TEXT --accept TEXT",
  "knowrun project plan NAME --pm ID --task T-001 --role ROLE [--scoped] [--check] [--output 产物/file ...]",
  "knowrun project bind NAME --pm ID --task T-001 --role ROLE --thread ID --run ID",
  "knowrun project brief NAME T-001",
  "knowrun project status NAME --pm ID --task T-001 --status 执行中|待验收|已验收|阻塞 [--note TEXT]",
  "knowrun project audit NAME",
].join("\n");
const id = value => typeof value === "string" && /^[\w][\w.:-]{0,255}$/.test(value);
const ticket = key => /^T-[0-9]{3,}$/.test(key ?? "");
const string = { type: "string" };

// A new controller only needs its own assignment or the owner of the next stage.
function locate(entries, { thread, name }) {
  assert((name === undefined && id(thread)) || (thread === undefined && validName(name)), usage);
  const matches = [];
  for (const entry of entries) {
    const owner = entry.members[0];
    const member = name ? (entry.name.toLowerCase() === name.toLowerCase() && owner)
      : entry.members.find(m => m.threadId === thread);
    if (member) matches.push({
      name: entry.name, mode: isTeam(entry) ? "team" : (entry.mode ?? "auto"),
      controller: member === owner, role: member.role, threadId: member.threadId, task: member.task,
    });
  }
  assert(matches.length <= 1, "重复登记，请先核对归属");
  return matches.length ? JSON.stringify(matches[0]) : "未登记";
}

// Inspect declared inputs only. Never open the referenced material or include it in the catalog.
function requiredInputs(text, strict) {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  let required = "";
  for (const field of ["分工依据", "必读", "按需"]) {
    const values = lines.filter(line => line.startsWith(field + "：") || line.startsWith(field + ":"))
      .map(line => line.slice(field.length + 1).trim());
    if (strict) assert(values.length === 1 && values[0], field + "须单独写一行且非空");
    if (field === "必读") required = values.join(" ");
  }
  if (required === "仅本单") return [];
  const refs = [];
  for (const [, file, section] of required.matchAll(/\[[^\]\n]*\]\(([^)#\n]+)(?:#([^)\n]*))?\)/g)) {
    const ref = file.trim().replaceAll("\\", "/");
    if (!ref || ref.startsWith("/") || /^[a-z][\w+.-]*:/i.test(ref)) continue;
    refs.push({ file: path.posix.normalize(ref), section });
  }
  if (strict) assert(refs.length, "必读须用相对 Markdown 链接指向具体材料，或写“仅本单”");
  return refs;
}

function overlapHint(dir, tasks, task, role, inputs) {
  if (!inputs.length) return "";
  const shared = [];
  for (const other of tasks) {
    if (other.id === task || other.role === role || !ticket(other.id)) continue;
    const source = local(dir, "任务", other.id + ".md");
    if (!hasFile(source)) continue;
    const prior = requiredInputs(read(source), false);
    const match = inputs.find(a => prior.some(b => a.file === b.file &&
      (!a.section || !b.section || a.section === b.section)));
    if (match) {
      const ref = match.file + (match.section ? "#" + match.section : "");
      shared.push(other.id + "（" + ref.slice(0, 90) + "）");
    }
  }
  if (!shared.length) return "";
  const examples = shared.slice(0, 3).join("、");
  return "\n必读重叠 " + examples + (shared.length > 3 ? " 等共 " + shared.length + " 单" : "") +
    "。核对能否复用成员或缩小到接口。共同基线和独立复核可保留。";
}

function init(entries, dir, name, input) {
  const { pm, mode, goal, accept } = input;
  assert(["team","solo"].includes(mode) && goal?.trim() && accept?.trim(), usage);
  const same = entries.find(e => e.members[0].threadId === pm || e.name.toLowerCase() === name.toLowerCase());
  if (same) {
    assert(same.name === name && same.members[0].threadId === pm && same.mode === mode &&
      hasFile(local(dir, "项目书.md")), "Name or controller already in use");
    return "已登记，保留原项目书";
  }
  assert(!entries.some(e => e.members.some(m => m.threadId === pm)), "Thread already assigned");
  fs.mkdirSync(dir);
  for (const folder of ["任务", "结果", "产物"]) fs.mkdirSync(local(dir, folder));
  const book = ["# " + name, "## 本轮目标", goal, "## 验收条件", accept,
    "## 当前状态", "已立项", "## 任务与结果", "| 工单 | 分工 | 状态 | 验收证据 |\n| --- | --- | --- | --- |", ""];
  fs.writeFileSync(local(dir, "项目书.md"), book.join("\n\n"), { flag: "wx" });
  entries.push({ name, mode, members: [{ role: "需求主控", threadId: pm }], tasks: [] });
  return "已创建 项目/" + name + "/项目书.md";
}

function edit(entries, dir, op, name, args) {
  const { pm, task, role, thread, run, status, note = "" } = args;
  assert(id(pm), "Expected the real controller ID");
  if (op === "init") return init(entries, dir, name, args);
  const project = entries.find(e => e.name === name);
  assert(project?.members[0].threadId === pm, "Controller mismatch");
  assert(isTeam(project), "Solo mode does not dispatch work");
  assert(ticket(task), "Expected ticket ID T-001");
  const tasks = project.tasks ??= [];
  const row = tasks.find(t => t.id === task);
  if (op === "plan") {
    assert(validName(role) && role.length <= 12 && role !== project.members[0].role, "Invalid member role");
    const text = read(local(dir, "任务", task + ".md"));
    const title = text.trim().split("\n")[0].replace(/^#*\s*/, "").trim().slice(0, 90);
    assert(title, "Empty ticket");
    const outputs = [...new Set(args.output ?? [])];
    for (const file of outputs) {
      output(dir, file);
      assert(!tasks.some(t => t.id !== task && t.status !== "已验收" && t.outputs?.includes(file)), "Concurrent output owner");
    }
    const hint = args.scoped || args.check
      ? overlapHint(dir, tasks, task, role, requiredInputs(text, true)) : "";
    if (row) {
      assert(row.title === title && row.role === role && JSON.stringify(outputs) === JSON.stringify(row.outputs), "Use a new ticket ID");
      return task + " · " + row.status + "，请先核对原回执" + hint;
    }
    if (args.check) return task + " · 预检通过，未登记" + hint;
    tasks.push({ id: task, title, role, outputs, status: "待派发" });
    return task + " · 待派发" + hint;
  }
  assert(row, "Record the ticket with plan before dispatch");
  if (op === "bind") {
    assert(id(thread) && thread !== pm && id(run) && role === row.role, "Expected a separate member and run receipt");
    if (row.threadId) {
      assert(thread === row.threadId && run === row.runId, "Cannot replace a receipt");
      return task + " · 已登记";
    }
    assert(!tasks.some(t => t.runId === run), "Run already assigned");
    const member = project.members.find(m => m.threadId === thread);
    if (!member) {
      assert(!entries.some(e => e.members.some(m => m.threadId === thread)), "Thread belongs to another requirement");
      assert(!project.members.some(m => m.role === role), "Reuse the existing member or select another role");
      project.members.push({ threadId: thread, role, task });
    } else {
      assert(member.role === role, "Member role mismatch");
      member.task = task;
    }
    Object.assign(row, { threadId: thread, runId: run, status: "执行中", note: "" });
  } else {
    assert(row.status !== "已验收", "Use a new ticket for revisions");
    assert(["执行中", "待验收", "已验收", "阻塞"].includes(status), usage);
    assert(status === "阻塞" || (row.threadId && row.runId), "Missing member receipt");
    if (["待验收", "已验收"].includes(status)) {
      assert(hasFile(local(dir, "结果", task + ".md")), "Missing member report");
      for (const file of row.outputs ?? []) assert(hasFile(output(dir, file)), "Missing output " + file);
    }
    if (status === "已验收") assert(row.status === "待验收", "Review the result first");
    if (["阻塞", "已验收"].includes(status)) assert(note.trim(), "Missing reason or evidence");
    Object.assign(row, { status, note: note.trim().slice(0, 240) });
  }
  return task + " · " + row.status;
}

export function execute(argv, cwd = process.cwd()) {
  const [op, ...args] = argv;
  if (!op || ["help","--help","-h"].includes(op)) return usage;
  const root = fs.realpathSync(cwd);
  if (op === "list") return JSON.stringify(catalog(root), null, 2);
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    pm: string, task: string, thread: string, run: string, mode: string, goal: string,
    role: string, status: string, accept: string, note: string, output: { ...string, multiple: true },
    ...(op === "locate" && { name: string }),
    ...(op === "plan" && { scoped: { type: "boolean" }, check: { type: "boolean" } }),
  } });
  if (op === "locate") {
    assert(positionals.length === 0, usage);
    return locate(catalog(root), values);
  }
  const [name, key] = positionals;
  assert(positionals.length === (op === "brief" ? 2 : 1), usage);
  const dir = requirement(root, name);
  if (op === "brief") {
    assert(ticket(key), "Invalid ticket");
    return read(local(dir, "任务", key + ".md"));
  }
  if (op === "audit") {
    const entry = catalog(root).find(e => e.name === name);
    assert(entry, "Unknown requirement");
    const issues = check(root, entry);
    assert(!issues.length, issues.join("\n"));
    return isTeam(entry) ? "登记检查通过，请再核实实际交付。" : "单人模式，仅自检。";
  }
  assert(["init","plan","bind","status"].includes(op), usage);
  if (values.check) return edit(catalog(root), dir, op, name, values);
  return change(root, rows => edit(rows, dir, op, name, values));
}

export function main(argv) {
  console.log(execute(argv));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (err) { console.error(err.message); process.exitCode = 1; }
}
