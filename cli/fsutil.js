import fs from "node:fs";
import path from "node:path";

const SKIP_NAMES = new Set([".DS_Store", "Thumbs.db", "node_modules", ".git", "__pycache__"]);

export const TEXT_EXT = new Set([
  ".md",
  ".markdown",
  ".sh",
  ".bash",
  ".zsh",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".yml",
  ".yaml",
  ".txt",
  ".py",
  ".ts",
]);

export function isTextFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (TEXT_EXT.has(ext)) return true;
  const base = path.basename(filePath);
  return base === "SKILL.md" || !ext;
}

export function posixRel(from, to) {
  return path.relative(from, to).split(path.sep).join("/");
}

export function expandHome(p) {
  if (typeof p !== "string") return p;
  if (p === "~") return process.env.HOME || process.env.USERPROFILE;
  if (p.startsWith("~/")) {
    return path.join(process.env.HOME || process.env.USERPROFILE, p.slice(2));
  }
  return p;
}

export function pathExists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

export function isUrl(ref) {
  return /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith("//");
}

export function isAnchor(ref) {
  return ref.startsWith("#");
}

export function stripHash(ref) {
  const i = ref.indexOf("#");
  return i === -1 ? ref : ref.slice(0, i);
}

export function underDir(child, parent) {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function walkFiles(dir, acc = []) {
  if (!pathExists(dir)) return acc;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_NAMES.has(entry.name) || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, acc);
    else if (entry.isFile() || entry.isSymbolicLink()) acc.push(full);
  }
  return acc;
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

export function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

export function copyFileEnsured(src, dest) {
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

export function realpath(p) {
  return fs.realpathSync(p);
}
