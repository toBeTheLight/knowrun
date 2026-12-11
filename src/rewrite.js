import fs from "node:fs";
import path from "node:path";
import { extractRawRefs } from "./scan.js";
import { isAnchor, isUrl, pathExists, stripHash } from "./fsutil.js";

export function destNameForKnowledge(relFromKnowledge, used) {
  const posix = relFromKnowledge.split(path.sep).join("/");
  const base = posix.split("/").pop();
  if (!used.has(base)) return base;
  const dashed = posix.replaceAll("/", "-");
  if (!used.has(dashed)) return dashed;
  let i = 2;
  while (used.has(`${dashed}-${i}`)) i += 1;
  return `${dashed}-${i}`;
}

export function destRelForScript(relFromScripts, used) {
  const posix = relFromScripts.split(path.sep).join("/");
  if (!used.has(posix)) return posix;
  const dashed = posix.replaceAll("/", "-");
  if (!used.has(dashed)) return dashed;
  let i = 2;
  while (used.has(`${dashed}-${i}`)) i += 1;
  return `${dashed}-${i}`;
}

export function relativeFrom(fromFile, toFile) {
  const rel = path.relative(path.dirname(fromFile), toFile).split(path.sep).join("/");
  if (!rel) return path.basename(toFile);
  return rel;
}

/** True when two refs from the same source file resolve to the same path on disk. */
export function sameResolvedRef(sourceFile, refA, refB) {
  const norm = (r) => stripHash(String(r).split("?")[0]);
  const a = norm(refA);
  const b = norm(refB);
  if (a === b) return true;
  if (!a || !b) return false;
  const dir = path.dirname(sourceFile);
  const absA = path.resolve(dir, a);
  const absB = path.resolve(dir, b);
  if (absA === absB) return true;
  try {
    return fs.realpathSync(absA) === fs.realpathSync(absB);
  } catch {
    return false;
  }
}

/**
 * sourceAbs -> destAbs (inside the skill package)
 */
export function rewriteContent(content, sourceFile, sourceToDest) {
  const refs = extractRawRefs(content, sourceFile);
  const replacements = [];
  for (const ref of refs) {
    if (isUrl(ref) || isAnchor(ref)) continue;
    const hashIndex = ref.indexOf("#");
    const hash = hashIndex === -1 ? "" : ref.slice(hashIndex);
    const stripped = stripHash(ref.split("?")[0]);
    const resolved = path.resolve(path.dirname(sourceFile), stripped);
    const dest = findDest(resolved, sourceToDest);
    if (!dest) continue;
    const fromDest = findDest(path.resolve(sourceFile), sourceToDest);
    if (!fromDest) continue;
    const next = relativeFrom(fromDest, dest);
    const toRef = next + hash;
    if (stripped === toRef || sameResolvedRef(sourceFile, stripped, next)) continue;
    replacements.push({ from: stripped, to: toRef });
  }
  replacements.sort((a, b) => b.from.length - a.from.length);
  let out = content;
  for (const { from, to } of replacements) {
    if (from === to) continue;
    out = replaceAllLiteral(out, from, to);
  }
  return out;
}

function findDest(resolved, sourceToDest) {
  if (sourceToDest.has(resolved)) return sourceToDest.get(resolved);
  if (pathExists(resolved)) {
    try {
      const real = fs.realpathSync(resolved);
      if (sourceToDest.has(real)) return sourceToDest.get(real);
    } catch {
      /* ignore */
    }
  }
  return null;
}

function replaceAllLiteral(haystack, needle, replacement) {
  if (!needle) return haystack;
  return haystack.split(needle).join(replacement);
}
