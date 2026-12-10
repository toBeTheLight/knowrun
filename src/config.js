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
    if (pathExists(path.join(dir, "skillwork.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function loadWorkspace(start = process.cwd()) {
  const root = findWorkspace(start);
  if (!root) {
    throw new Error("No skillwork.yaml found. Run `skillwork init` or cd into a workspace.");
  }
  const raw = fs.readFileSync(path.join(root, "skillwork.yaml"), "utf8");
  const parsed = raw.trim() ? yaml.load(raw) || {} : {};
  if (parsed && typeof parsed !== "object") {
    throw new Error("skillwork.yaml must be a mapping");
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

export function skillDistDir(root, config, name) {
  const override = config.skills?.[name]?.dist;
  if (override) return path.resolve(root, expandHome(String(override)));
  return path.resolve(root, config.distRoot, name);
}

export function assertDistAllowed(root, dest, linkRoot) {
  const resolved = path.resolve(dest);
  const banned = [
    path.join(root, "skills"),
    path.join(root, "knowledge"),
    path.join(root, "scripts"),
  ];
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

export function knowledgeRoot(root) {
  return path.join(root, "knowledge");
}

export function scriptsRoot(root) {
  return path.join(root, "scripts");
}
