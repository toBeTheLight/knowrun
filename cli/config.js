import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import yaml from "js-yaml";
import { expandHome, pathExists } from "./fsutil.js";

export function defaultLinkRoot() {
  return path.join(os.homedir(), ".agents", "skills");
}

export function findWorkspace(start = process.cwd()) {
  let dir = path.resolve(start);
  while (true) {
    if (pathExists(path.join(dir, "knowrun.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function loadWorkspace(start = process.cwd()) {
  const root = findWorkspace(start);
  if (!root) {
    throw new Error("No knowrun.yaml found. Run `knowrun init` or cd into a workspace.");
  }
  const raw = fs.readFileSync(path.join(root, "knowrun.yaml"), "utf8");
  const parsed = raw.trim() ? yaml.load(raw) || {} : {};
  if (parsed && typeof parsed !== "object") {
    throw new Error("knowrun.yaml must be a mapping");
  }
  const config = {
    linkRoot: path.resolve(expandHome(parsed.linkRoot || defaultLinkRoot())),
    distRoot: parsed.distRoot || "dist",
    skills: parsed.skills && typeof parsed.skills === "object" ? parsed.skills : {},
  };
  return { root, config };
}

export function listSkillNames(root) {
  const skillsDir = path.join(root, "skills");
  if (!pathExists(skillsDir)) return [];
  return fs
    .readdirSync(skillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() || d.isSymbolicLink())
    .map((d) => d.name)
    .filter((name) => pathExists(path.join(skillsDir, name, "SKILL.md")))
    .sort();
}

export function skillSourceDir(root, name) {
  return path.join(root, "skills", name);
}

export function skillEntry(config, name) {
  const entry = config.skills?.[name];
  if (entry && typeof entry === "object") return entry;
  return {};
}

/** Default true. Set `link: false` in knowrun.yaml to skip bulk `knowrun link`. */
export function skillLinkEnabled(config, name) {
  const entry = skillEntry(config, name);
  if (entry.link === false) return false;
  return true;
}

export function skillDistDir(root, config, name) {
  const override = skillEntry(config, name).dist;
  if (override) return path.resolve(root, expandHome(String(override)));
  return path.resolve(root, config.distRoot, name);
}

/** Default: sibling file `<distDir>.zip`. */
export function skillZipPath(root, config, name) {
  const dest = skillDistDir(root, config, name);
  return `${dest}.zip`;
}

export const RESERVED_DIR_NAMES = new Set(["skills", "dist", ".git", "node_modules", ".agents"]);
export const RESERVED_ROOT_FILES = new Set([
  "knowrun.yaml",
  "knowrun.lock",
  "AGENTS.md",
  "CLAUDE.md",
  ".gitignore",
]);

export function assertDistAllowed(root, dest, linkRoot) {
  const resolved = path.resolve(dest);
  const banned = [path.join(root, "skills"), path.join(root, "scripts")];
  for (const b of banned) {
    if (resolved === b || resolved.startsWith(b + path.sep)) {
      throw new Error(`dist path must not be inside ${path.relative(root, b) || b}: ${dest}`);
    }
  }
  if (resolved === path.resolve(linkRoot) || resolved.startsWith(path.resolve(linkRoot) + path.sep)) {
    throw new Error(`dist path must not be the link root (${linkRoot})`);
  }
}

export function resolveSkillNames(root, names) {
  const available = listSkillNames(root);
  if (!names || names.length === 0) return available;
  const missing = names.filter((n) => !available.includes(n));
  if (missing.length) {
    throw new Error(`Skill not found (need skills/<name>/SKILL.md): ${missing.join(", ")}`);
  }
  return names;
}

export function scriptsRoot(root) {
  return path.join(root, "scripts");
}
