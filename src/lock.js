import fs from "node:fs";
import path from "node:path";
import { pathExists } from "./fsutil.js";

export function lockFile(root) {
  return path.join(root, "skillwork.lock");
}

export function loadLock(root) {
  const p = lockFile(root);
  if (!pathExists(p)) return { version: 1, skills: {} };
  const data = JSON.parse(fs.readFileSync(p, "utf8"));
  return {
    version: 1,
    skills: data.skills && typeof data.skills === "object" ? data.skills : {},
  };
}

export function saveLock(root, lock) {
  const sorted = { version: 1, skills: {} };
  for (const name of Object.keys(lock.skills).sort()) {
    const entry = lock.skills[name];
    const files = {};
    for (const key of Object.keys(entry.files || {}).sort()) {
      files[key] = entry.files[key];
    }
    sorted.skills[name] = { dist: entry.dist, files };
  }
  fs.writeFileSync(lockFile(root), JSON.stringify(sorted, null, 2) + "\n");
}
