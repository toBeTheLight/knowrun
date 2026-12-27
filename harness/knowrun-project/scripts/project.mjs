#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { assert, catalog, change, check, hasFile, isTeam, local, output, read, requirement, validName } from "./store.mjs";

const usage = [
  "knowrun project list",
  "knowrun project init NAME --pm ID --mode team|solo --goal TEXT --accept TEXT",
  "knowrun project plan NAME --pm ID --task T-001 --role ROLE [--output 产物/file ...]",
  "knowrun project bind NAME --pm ID --task T-001 --role ROLE --thread ID --run ID",
  "knowrun project brief NAME T-001",
  "knowrun project status NAME --pm ID --task T-001 --status 执行中|待验收|已验收|阻塞 [--note TEXT]",
  "knowrun project audit NAME",
].join("\n");
const id = value => typeof value === "string" && /^[\w][\w.:-]{0,255}$/.test(value);
const ticket = key => /^T-[0-9]{3,}$/.test(key ?? "");
const string = { type: "string" };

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
    const title = read(local(dir, "任务", task + ".md")).trim().split("\n")[0].replace(/^#*\s*/, "").trim().slice(0, 90);
    assert(title, "Empty ticket");
    const outputs = [...new Set(args.output ?? [])];
    for (const file of outputs) {
      output(dir, file);
      assert(!tasks.some(t => t.id !== task && t.status !== "已验收" && t.outputs?.includes(file)), "Concurrent output owner");
    }
    if (row) {
      assert(row.title === title && row.role === role && JSON.stringify(outputs) === JSON.stringify(row.outputs), "Use a new ticket ID");
      return task + " · " + row.status + "，请先核对原回执";
    }
    tasks.push({ id: task, title, role, outputs, status: "待派发" });
    return task + " · 待派发";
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
  } });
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
  return change(root, rows => edit(rows, dir, op, name, values));
}

export function main(argv) {
  console.log(execute(argv));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (err) { console.error(err.message); process.exitCode = 1; }
}
