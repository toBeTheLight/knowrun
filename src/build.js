import fs from "node:fs";
import path from "node:path";
import {
  assertDistAllowed,
  listSkillNames,
  loadWorkspace,
  resolveSkillNames,
  scriptsRoot,
  skillDistDir,
  skillSourceDir,
} from "./config.js";
import { collectGraph, inputMap } from "./scan.js";
import { destNameForKnowledge, destRelForScript, rewriteContent } from "./rewrite.js";
import { hashFile, hashesEqual } from "./hash.js";
import { loadLock, saveLock } from "./lock.js";
import {
  copyFileEnsured,
  isTextFile,
  pathExists,
  posixRel,
  realpath,
  rmrf,
  underDir,
  walkFiles,
} from "./fsutil.js";
import { packSkillDist } from "./pack.js";


export function planInputs(root, skillName) {
  const files = collectGraph(root, skillName);
  const map = inputMap(root, files, skillName);
  const hashes = {};
  for (const rel of Object.keys(map).sort()) {
    hashes[rel] = hashFile(map[rel]);
  }
  return { files, hashes };
}

export function needsBuild(lockEntry, hashes, distRel) {
  if (!lockEntry) return true;
  if (lockEntry.dist !== distRel) return true;
  return !hashesEqual(lockEntry.files, hashes);
}

export function assignDestinations(root, skillName, files, destRoot) {
  const skillDir = realpath(skillSourceDir(root, skillName));
  const workspaceReal = realpath(root);
  const scRoot = pathExists(scriptsRoot(root)) ? realpath(scriptsRoot(root)) : null;

  const sourceToDest = new Map();
  const usedRefs = new Set();
  const usedScripts = new Set();

  for (const file of walkFiles(skillDir)) {
    const rel = path.relative(skillDir, file);
    const dest = path.join(destRoot, rel);
    let key;
    try {
      key = realpath(file);
    } catch {
      key = file;
    }
    if (!underDir(key, skillDir)) continue;
    sourceToDest.set(key, dest);
    const posix = rel.split(path.sep).join("/");
    if (posix.startsWith("references/")) usedRefs.add(posix.slice("references/".length));
    if (posix.startsWith("scripts/")) usedScripts.add(posix.slice("scripts/".length));
  }

  for (const f of files) {
    if (f.role === "knowledge") {
      const rel = path.relative(workspaceReal, f.source);
      const name = destNameForKnowledge(rel, usedRefs);
      usedRefs.add(name);
      sourceToDest.set(f.source, path.join(destRoot, "references", name));
    } else if (f.role === "script") {
      if (!scRoot) continue;
      const rel = path.relative(scRoot, f.source);
      const name = destRelForScript(rel, usedScripts);
      usedScripts.add(name);
      sourceToDest.set(f.source, path.join(destRoot, "scripts", ...name.split("/")));
    }
  }

  return sourceToDest;
}

export function writeSkillPackage(root, skillName, files, destRoot) {
  rmrf(destRoot);
  const skillDir = skillSourceDir(root, skillName);
  const sourceToDest = assignDestinations(root, skillName, files, destRoot);

  for (const [, dest] of sourceToDest) {
    const src = findSource(sourceToDest, dest);
    copyFileEnsured(src, dest);
  }

  // skill files that were walked might already be in the map; copy is done.
  // Rewrite text files that we placed.
  for (const [src, dest] of sourceToDest) {
    if (!isTextFile(dest)) continue;
    const original = fs.readFileSync(src, "utf8");
    const next = rewriteContent(original, src, sourceToDest);
    fs.writeFileSync(dest, next);
  }

  if (!pathExists(path.join(destRoot, "SKILL.md"))) {
    copyFileEnsured(path.join(skillDir, "SKILL.md"), path.join(destRoot, "SKILL.md"));
  }

  return sourceToDest;
}

function findSource(sourceToDest, dest) {
  for (const [src, d] of sourceToDest) {
    if (d === dest) return src;
  }
  throw new Error(`No source for ${dest}`);
}

export async function buildCommand(args, cwd = process.cwd()) {
  const all = args.includes("--all");
  const names = args.filter((a) => a !== "--all");
  const { root, config } = loadWorkspace(cwd);
  const targets = resolveSkillNames(root, names);
  if (targets.length === 0) {
    console.log("No skills found under skills/*/SKILL.md");
    return { built: [], skipped: [] };
  }

  const lock = loadLock(root);
  const built = [];
  const skipped = [];

  const force = all || names.length > 0;

  for (const name of force && names.length > 0 ? names : all ? listSkillNames(root) : targets) {
    const dest = skillDistDir(root, config, name);
    assertDistAllowed(root, dest, config.linkRoot);
    const distRel = posixRel(root, dest);
    const { files, hashes } = planInputs(root, name);
    const prev = lock.skills[name];
    if (!force && !needsBuild(prev, hashes, distRel)) {
      skipped.push(name);
      continue;
    }
    writeSkillPackage(root, name, files, dest);
    const zipPath = packSkillDist(root, config, name, dest);
    lock.skills[name] = { dist: distRel, files: hashes };
    built.push(name);
    if (zipPath) {
      console.log(`built ${name} -> ${distRel} (+ ${posixRel(root, zipPath)})`);
    } else {
      console.log(`built ${name} -> ${distRel}`);
    }
  }

  saveLock(root, lock);
  if (skipped.length) console.log(`unchanged: ${skipped.join(", ")}`);
  return { built, skipped };
}
