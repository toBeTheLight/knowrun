import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assert, catalog, catalogPath, local } from "../harness/knowrun-project/scripts/store.mjs";

const skill = fileURLToPath(new URL("../harness/knowrun-project/", import.meta.url));
export const resources = [
  "SKILL.md", "agents/openai.yaml", "references/workflow.md",
  "scripts/project.mjs", "scripts/store.mjs",
];

export function setup(directory = ".") {
  fs.mkdirSync(directory, { recursive: true });
  const root = fs.realpathSync(directory);
  const dest = local(root, ".agents", "skills", "knowrun-project");
  const files = resources.map(file => {
    const target = local(dest, ...file.split("/"));
    const bytes = fs.readFileSync(path.join(skill, file));
    if (!fs.existsSync(target)) return { target, bytes };
    assert(fs.statSync(target).isFile() && fs.readFileSync(target).equals(bytes),
      "Existing skill differs. Preserve your edits and move the old skill aside first: " + file);
  }).filter(Boolean);

  // Validate all existing data before creating any files. Never replace local state.
  catalog(root);
  const state = catalogPath(root);
  if (!fs.existsSync(state)) files.push({ target: state, bytes: "[]\n" });
  for (const { target, bytes } of files) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, bytes, { flag: "wx" });
  }
  return root;
}
