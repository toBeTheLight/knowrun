import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

export const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

export function validName(value) {
  return typeof value === "string" && value === value.trim() &&
    /^[\p{L}\p{N}_][\p{L}\p{N} ·_-]{0,47}$/u.test(value) &&
    !/^(con|prn|aux|nul|com\d|lpt\d|模板)$/i.test(value);
}

// Work relative to a single physical root. Refuse links even for a missing leaf.
export function local(root, ...parts) {
  let file = root;
  for (const part of parts) {
    assert(typeof part === "string" && part && !/[\\/:*\0]/.test(part) && !/[. ]$/.test(part), "Invalid workspace path");
    file = path.join(file, part);
    assert(!fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink(), "Refusing a linked workspace entry");
  }
  return file;
}

export function read(file) {
  const stat = fs.statSync(file);
  assert(stat.isFile() && stat.size <= 1024 * 1024, "Expected a text file up to 1 MiB");
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
}

export const catalogPath = root => local(root, "项目", "工作台.json");
export function catalog(root) {
  const file = catalogPath(root);
  if (!fs.existsSync(file)) return [];
  const rows = JSON.parse(read(file));
  assert(Array.isArray(rows) && rows.every(row =>
    validName(row?.name) && Array.isArray(row.members) && row.members[0]?.threadId &&
    Array.isArray(row.tasks ?? [])), "Invalid project catalog");
  return rows;
}

export function change(root, update) {
  const file = catalogPath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lock = local(root, "项目", ".knowrun-init.lock");
  fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
  const tmp = file + "." + randomUUID();
  try {
    const entries = catalog(root);
    const result = update(entries);
    const json = JSON.stringify(entries, null, 2) + "\n";
    assert(Buffer.byteLength(json) <= 1024 * 1024, "Catalog size limit reached");
    fs.writeFileSync(tmp, json, { flag: "wx" });
    fs.renameSync(tmp, file);
    return result;
  } finally {
    try {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    } finally {
      fs.unlinkSync(lock);
    }
  }
}

export function requirement(root, name) {
  assert(validName(name), "Use a short requirement name without path separators");
  return local(root, "项目", name);
}
export function output(root, ref) {
  assert(typeof ref === "string" && ref.startsWith("产物/"), "Expected a relative 产物/ path");
  return local(root, ...ref.split("/"));
}
export function isTeam(entry) {
  return entry.mode === "team" || (entry.mode !== "solo" && entry.members.length > 1);
}
export function check(root, entry) {
  const issues = [];
  if (!isTeam(entry)) return issues;
  const dir = requirement(root, entry.name);
  const tasks = entry.tasks ?? [];
  const files = new Set();
  const workers = new Set(entry.members.slice(1).map(m => m.threadId));
  if (!tasks.length) issues.push("尚未派发核心交付");
  for (const t of tasks) {
    if (t.status !== "已验收") issues.push(t.id + " · " + t.status);
    if (!workers.has(t.threadId) || !t.runId) {
      issues.push(t.id + " · 缺少执行回执");
      continue;
    }
    for (const ref of t.outputs || []) {
      files.add(ref);
      if (!hasFile(output(dir, ref))) issues.push("缺少产物 " + ref);
    }
    if (!hasFile(local(dir, "结果", t.id + ".md"))) issues.push(t.id + " · 缺少结果页");
  }
  const text = read(local(dir, "项目书.md"));
  for (const [, ref] of text.matchAll(/\]\((?:\.\/)?(产物\/[^)#]+)/g)) {
    const name = decodeURIComponent(ref);
    if (!files.has(name)) issues.push("未关联工单 " + name);
  }
  return [...new Set(issues)];
}

export function hasFile(file) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  return stat?.isFile() && stat.size > 0;
}
