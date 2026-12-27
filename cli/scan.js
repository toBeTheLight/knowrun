import fs from "node:fs";
import path from "node:path";
import {
  isAnchor,
  isTextFile,
  isUrl,
  pathExists,
  realpath,
  stripHash,
  underDir,
  walkFiles,
} from "./fsutil.js";
import {
  RESERVED_DIR_NAMES,
  RESERVED_ROOT_FILES,
  scriptsRoot,
  skillSourceDir,
} from "./config.js";

const MD_LINK = /!?\[(?:[^\]]*)]\(\s*<?([^>\s)]+?)(?:\s+(?:"[^"]*"|'[^']*'))?\s*>?\)/g;
const FENCE = /```[^\n]*\n([\s\S]*?)```/g;
const SOURCE = /^\s*(?:source|\.)\s+(?:"([^"]+)"|'([^']+)'|(\S+))/gm;
const REQUIRE = /require\(\s*['"](\.[^'"]+)['"]\s*\)/g;
const FROM_IMPORT = /(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]\s*\)?/g;
const MODULE_EXTS = [".js", ".mjs", ".cjs", ".json", ".sh", ".py", ".md"];

/** API placeholders and ellipsis paths in docs, not filesystem refs. */
export function isDocumentationPath(ref) {
  if (!ref) return true;
  if (ref.startsWith("...") || ref.includes(".../")) return true;
  if (/\{[^{}]+\}/.test(ref)) return true;
  if (/\/xxx\./i.test(ref) || /\/xxx$/i.test(ref)) return true;
  return false;
}

function stripInlineCode(text) {
  return text.replace(/`[^`]*`/g, "");
}

export function isRelativeFileRef(ref) {
  if (isDocumentationPath(ref)) return false;
  return ref.startsWith("./") || ref.startsWith("../");
}

function underSkillDev(skillDir, file) {
  const rel = path.relative(skillDir, file);
  return rel === "dev" || rel.startsWith(`dev${path.sep}`);
}

export function resolveExistingPath(resolved) {
  if (pathExists(resolved)) return resolved;
  for (const ext of MODULE_EXTS) {
    const candidate = resolved + ext;
    if (pathExists(candidate)) return candidate;
  }
  return resolved;
}

export function extractRawRefs(content, filePath) {
  const refs = [];
  const ext = path.extname(filePath).toLowerCase();
  const base = path.basename(filePath);

  if (ext === ".md" || ext === ".markdown" || base === "SKILL.md") {
    let m;
    const mdBody = stripInlineCode(content);
    const linkRe = new RegExp(MD_LINK.source, "g");
    while ((m = linkRe.exec(mdBody))) refs.push(m[1]);
    const fenceRe = new RegExp(FENCE.source, "g");
    while ((m = fenceRe.exec(content))) refs.push(...pathsFromText(m[1]));
  }

  if (ext === ".sh" || ext === ".bash" || ext === ".zsh") {
    let m;
    const srcRe = new RegExp(SOURCE.source, "gm");
    while ((m = srcRe.exec(content))) refs.push(m[1] || m[2] || m[3]);
    refs.push(...pathsFromText(content));
  }

  if (ext === ".js" || ext === ".mjs" || ext === ".cjs") {
    let m;
    const reqRe = new RegExp(REQUIRE.source, "g");
    while ((m = reqRe.exec(content))) refs.push(m[1]);
    const fromRe = new RegExp(FROM_IMPORT.source, "g");
    while ((m = fromRe.exec(content))) refs.push(m[1]);
  }

  return [...new Set(refs.filter((r) => r && !r.includes("$") && !r.includes("`")))];
}

function pathsFromText(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    for (const token of line.split(/\s+/)) {
      const cleaned = token.replace(/^['"`]+|['"`]+$/g, "");
      if (!cleaned) continue;
      if (cleaned.startsWith("-")) continue;
      if (isUrl(cleaned) || isAnchor(cleaned)) continue;
      if (cleaned === "/" || /^\/+$/.test(cleaned)) continue;
      if (!isRelativeFileRef(cleaned)) continue;
      const cut = cleaned.replace(/[),;]+$/, "");
      out.push(cut);
    }
  }
  return out;
}

function classify(realFile, skillReal, workspaceReal, scriptsReal) {
  if (underDir(realFile, skillReal)) return "skill";
  if (scriptsReal && underDir(realFile, scriptsReal)) return "script";
  if (!underDir(realFile, workspaceReal)) return "outside";
  const rel = path.relative(workspaceReal, realFile);
  const top = rel.split(path.sep)[0];
  if (RESERVED_DIR_NAMES.has(top)) return "outside";
  if (!rel.includes(path.sep) && RESERVED_ROOT_FILES.has(path.basename(realFile))) return "outside";
  return "knowledge";
}

function optionalReal(dir) {
  if (!pathExists(dir)) return null;
  try {
    return realpath(dir);
  } catch {
    return dir;
  }
}

export function collectGraph(root, skillName) {
  const skillDir = skillSourceDir(root, skillName);
  const skillMd = path.join(skillDir, "SKILL.md");
  if (!pathExists(skillMd)) {
    throw new Error(`Missing ${path.relative(root, skillMd)}`);
  }

  const skillReal = realpath(skillDir);
  const workspaceReal = realpath(root);
  const scriptsReal = optionalReal(scriptsRoot(root));

  const queue = [];
  const seen = new Set();
  const files = [];

  for (const file of walkFiles(skillDir)) {
    if (underSkillDev(skillDir, file)) continue;
    queue.push(file);
  }
  if (!queue.includes(skillMd)) queue.unshift(skillMd);

  while (queue.length) {
    const file = queue.shift();
    if (underSkillDev(skillDir, file)) continue;
    let real;
    try {
      real = realpath(file);
    } catch {
      throw new Error(`Broken path: ${file}`);
    }
    if (seen.has(real)) continue;
    seen.add(real);

    const role = classify(real, skillReal, workspaceReal, scriptsReal);
    files.push({ source: real, role, from: file });

    if (!isTextFile(real)) continue;
    const content = fs.readFileSync(real, "utf8");
    const refs = extractRawRefs(content, real);
    for (const ref of refs) {
      enqueueRef(ref, real, root, skillReal, workspaceReal, scriptsReal, queue);
    }
  }

  return files;
}

function enqueueRef(ref, fromFile, root, skillReal, workspaceReal, scriptsReal, queue) {
  if (isUrl(ref) || isAnchor(ref)) return;
  const stripped = stripHash(ref.split("?")[0]);
  if (!stripped) return;

  const resolved = resolveExistingPath(path.resolve(path.dirname(fromFile), stripped));
  if (!pathExists(resolved)) {
    if (looksLocal(stripped)) {
      throw new Error(`Missing file referenced from ${fromFile}: ${ref}`);
    }
    return;
  }

  let real;
  try {
    real = realpath(resolved);
  } catch {
    throw new Error(`Broken symlink referenced from ${fromFile}: ${ref}`);
  }

  const role = classify(real, skillReal, workspaceReal, scriptsReal);
  if (role === "outside") {
    throw new Error(
      `Path ${ref} in ${fromFile} is outside the workspace, in a reserved path, or in another skill (${real})`,
    );
  }
  queue.push(real);
}

function looksLocal(ref) {
  if (isDocumentationPath(ref)) return false;
  if (ref.startsWith("./") || ref.startsWith("../")) {
    const base = path.posix.basename(ref.split("?")[0]);
    if (!path.posix.extname(base) && !base.includes(".")) {
      const rel = ref.replace(/^\.\//, "");
      if (!rel.startsWith("../") && !rel.includes("/")) return false;
    }
    return true;
  }
  if (!ref.includes("/") && /\.(md|markdown|sh|js|mjs|cjs|py|json)$/i.test(ref)) return true;
  return false;
}

export function inputMap(root, files, skillName) {
  const skillDir = skillSourceDir(root, skillName);
  const map = {};
  const add = (abs) => {
    const rel = path.relative(root, abs).split(path.sep).join("/");
    map[rel] = abs;
  };
  for (const file of walkFiles(skillDir)) {
    try {
      add(realpath(file));
    } catch {
      add(file);
    }
  }
  for (const f of files) {
    if (f.role === "knowledge" || f.role === "script") add(f.source);
  }
  return map;
}
