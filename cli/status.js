import path from "node:path";
import {
  listSkillNames,
  loadWorkspace,
  skillDistDir,
  skillLinkEnabled,
  skillSourceDir,
} from "./config.js";
import { planInputs, needsBuild } from "./build.js";
import { loadLock } from "./lock.js";
import { pathExists, posixRel } from "./fsutil.js";
import { isOurLink } from "./link.js";

export async function statusCommand(_args, cwd = process.cwd()) {
  const { root, config } = loadWorkspace(cwd);
  const names = listSkillNames(root);
  const lock = loadLock(root);
  if (names.length === 0) {
    console.log("No skills under skills/*/SKILL.md");
    return [];
  }

  const rows = [];
  for (const name of names) {
    const source = skillSourceDir(root, name);
    const dest = skillDistDir(root, config, name);
    const linkDest = path.join(config.linkRoot, name);
    const linkOff = !skillLinkEnabled(config, name);
    const linked = !linkOff && isOurLink(linkDest, source);
    const linkState = linkOff ? "off" : linked ? "yes" : "no";
    const { hashes } = planInputs(root, name);
    const distRel = posixRel(root, dest);
    const stale = needsBuild(lock.skills[name], hashes, distRel);
    const distExists = pathExists(path.join(dest, "SKILL.md"));
    const line = `${name}\tlink=${linkState}\tdist=${distExists ? distRel : "missing"}\t${stale ? "stale" : "ok"}`;
    console.log(line);
    rows.push({ name, linkOff, linked, distExists, stale, distRel });
  }
  return rows;
}
