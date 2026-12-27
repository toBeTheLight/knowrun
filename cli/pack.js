import { execFileSync, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  skillDistDir,
  skillEntry,
  skillSourceDir,
  skillZipPath,
} from "./config.js";
import { expandHome, pathExists, posixRel, rmrf, walkFiles } from "./fsutil.js";

export function readPublishfiles(skillDir) {
  const pf = path.join(skillDir, ".publishfiles");
  if (!pathExists(pf)) return null;
  return fs
    .readFileSync(pf, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

export function resolvePackOptions(root, config, skillName) {
  const skillDir = skillSourceDir(root, skillName);
  const entry = skillEntry(config, skillName);
  if (entry.pack !== true && (!entry.pack || typeof entry.pack !== "object")) {
    return { enabled: false };
  }

  const pack = typeof entry.pack === "object" ? entry.pack : {};
  if (pack.zip === false) return { enabled: false };

  let files = pack.files ?? pack.include;
  if (typeof files === "string") files = [files];
  if (Array.isArray(files) && files.length === 0) files = null;
  if (!files) files = readPublishfiles(skillDir);

  let prepack = pack.prepack ?? pack.beforePack ?? [];
  if (typeof prepack === "string") prepack = [prepack];
  if (!Array.isArray(prepack)) prepack = [];

  const zipPath =
    pack.zipPath != null
      ? path.resolve(root, expandHome(String(pack.zipPath)))
      : skillZipPath(root, config, skillName);

  return {
    enabled: true,
    files: files || null,
    prepack,
    zipPath,
  };
}

export function expandPackManifest(destRoot, entries) {
  const relPaths = [];
  const addFile = (rel) => {
    const norm = rel.split(path.sep).join("/");
    if (norm && !relPaths.includes(norm)) relPaths.push(norm);
  };

  if (!entries) {
    for (const abs of walkFiles(destRoot)) {
      addFile(posixRel(destRoot, abs));
    }
    return relPaths.sort();
  }

  for (const raw of entries) {
    const entry = raw.trim().replace(/\/+$/, "") || raw.trim();
    if (!entry) continue;
    const abs = path.join(destRoot, entry);
    if (!pathExists(abs)) {
      throw new Error(`pack manifest path missing under dist: ${entry}`);
    }
    const st = fs.lstatSync(abs);
    if (st.isDirectory()) {
      for (const f of walkFiles(abs)) addFile(posixRel(destRoot, f));
    } else {
      addFile(entry);
    }
  }
  return relPaths.sort();
}

export function runPrepack(destRoot, commands, env = {}) {
  for (const cmd of commands) {
    if (!cmd || !String(cmd).trim()) continue;
    execSync(String(cmd), {
      cwd: destRoot,
      stdio: "inherit",
      env: { ...process.env, ...env },
    });
  }
}

export function createZipArchive(destRoot, relPaths, zipPath) {
  if (relPaths.length === 0) {
    throw new Error(`pack zip is empty: ${zipPath}`);
  }
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  if (pathExists(zipPath)) fs.unlinkSync(zipPath);

  try {
    const windows = process.platform === "win32";
    const args = windows ? ["-a", "-cf", zipPath, "--null", "-T", "-"] : ["-q", zipPath, "-@"];
    execFileSync(windows ? "tar.exe" : "zip", args, {
      cwd: destRoot,
      input: windows ? relPaths.join("\0") + "\0" : relPaths.join("\n") + "\n",
      maxBuffer: 64 * 1024 * 1024,
    });
  } catch (err) {
    if (err.code === "ENOENT") {
      throw new Error("pack requires zip, or tar.exe with ZIP support on Windows");
    }
    throw err;
  }
}

export function packSkillDist(root, config, skillName, destRoot) {
  const opts = resolvePackOptions(root, config, skillName);
  if (!opts.enabled) return null;

  const env = {
    KNOWRUN_ROOT: root,
    KNOWRUN_SKILL: skillName,
    KNOWRUN_DIST: destRoot,
  };
  if (opts.prepack.length) runPrepack(destRoot, opts.prepack, env);

  const relPaths = expandPackManifest(destRoot, opts.files);
  createZipArchive(destRoot, relPaths, opts.zipPath);
  return opts.zipPath;
}
