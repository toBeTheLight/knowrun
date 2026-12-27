import fs from "node:fs";
import path from "node:path";
import {
  listSkillNames,
  loadWorkspace,
  resolveSkillNames,
  skillLinkEnabled,
  skillSourceDir,
} from "./config.js";
import { ensureDir, pathExists, realpath } from "./fsutil.js";

function linkPath(linkRoot, name) {
  return path.join(linkRoot, name);
}

function readLinkTarget(dest) {
  const raw = fs.readlinkSync(dest);
  return path.resolve(path.dirname(dest), raw);
}

export function isOurLink(dest, expectedTarget) {
  if (!pathExists(dest)) return false;
  const st = fs.lstatSync(dest);
  if (!st.isSymbolicLink()) return false;
  try {
    return realpath(readLinkTarget(dest)) === realpath(expectedTarget);
  } catch {
    return path.resolve(readLinkTarget(dest)) === path.resolve(expectedTarget);
  }
}

export function linkSkill(linkRoot, name, sourceDir) {
  ensureDir(linkRoot);
  const dest = linkPath(linkRoot, name);
  const target = path.resolve(sourceDir);

  let st;
  try {
    st = fs.lstatSync(dest);
  } catch {
    st = null;
  }
  if (st) {
    if (st.isSymbolicLink()) {
      if (isOurLink(dest, target)) return "exists";
      throw new Error(
        `${dest} is already a symlink to ${readLinkTarget(dest)}, not ${target}. Refusing to overwrite.`,
      );
    }
    throw new Error(`${dest} already exists and is not a knowrun link. Refusing to overwrite.`);
  }

  fs.symlinkSync(target, dest, process.platform === "win32" ? "junction" : "dir");
  return "linked";
}

export function unlinkSkill(linkRoot, name, sourceDir) {
  const dest = linkPath(linkRoot, name);
  let st;
  try {
    st = fs.lstatSync(dest);
  } catch {
    return "missing";
  }
  if (!st.isSymbolicLink()) {
    throw new Error(`${dest} is not a symlink. Refusing to delete.`);
  }
  if (!isOurLink(dest, sourceDir)) {
    throw new Error(`${dest} does not point at ${sourceDir}. Refusing to delete.`);
  }
  fs.unlinkSync(dest);
  return "unlinked";
}

function resolveLinkTargets(root, config, args) {
  const explicit = args.length > 0;
  let names = resolveSkillNames(root, args);
  if (!explicit) {
    names = names.filter((name) => skillLinkEnabled(config, name));
  }
  return { names, explicit };
}

export async function linkCommand(args, cwd = process.cwd()) {
  const { root, config } = loadWorkspace(cwd);
  const all = listSkillNames(root);
  const { names, explicit } = resolveLinkTargets(root, config, args);
  if (all.length === 0) {
    console.log("No skills to link");
    return [];
  }
  const results = [];
  if (!explicit) {
    for (const name of all) {
      if (skillLinkEnabled(config, name)) continue;
      console.log(`skipped ${name} (link: false in knowrun.yaml)`);
      results.push({ name, action: "skipped" });
    }
  }
  for (const name of names) {
    const source = skillSourceDir(root, name);
    const action = linkSkill(config.linkRoot, name, source);
    console.log(`${action} ${name} -> ${path.join(config.linkRoot, name)}`);
    results.push({ name, action });
  }
  return results;
}

export async function unlinkCommand(args, cwd = process.cwd()) {
  const { root, config } = loadWorkspace(cwd);
  const { names } = resolveLinkTargets(root, config, args);
  const results = [];
  for (const name of names) {
    const source = skillSourceDir(root, name);
    const action = unlinkSkill(config.linkRoot, name, source);
    console.log(`${action} ${name}`);
    results.push({ name, action });
  }
  return results;
}
