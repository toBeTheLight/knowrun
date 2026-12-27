import fs from "node:fs";
import path from "node:path";
import { pathExists } from "./fsutil.js";

const YAML = `# knowrun workspace
# Omitted keys use defaults.
# linkRoot: ~/.agents/skills
# distRoot: dist
# skills:
#   example-skill:
#     dist: dist/example-skill
#     link: false   # optional; skip bulk knowrun link
#     pack:
#       prepack: node dev/tool/scripts/build.js
#       files:           # zip contents; default: skill .publishfiles, else whole dist
#         - SKILL.md
#         - 工作流/
#         - dev/compile-artifact/
#       zipPath: dist/example-skill.zip
#     pack: false       # skip zip
#
# Knowledge folders are not reserved. Put docs anywhere in this workspace
# (知识库/, docs/, knowledge/, …) and reference them with relative paths.
`;

const GITIGNORE = `dist/
.DS_Store
`;

export function initWorkspace(dir = process.cwd()) {
  const root = path.resolve(dir);
  const yamlPath = path.join(root, "knowrun.yaml");
  if (pathExists(yamlPath)) {
    throw new Error(`Already a knowrun workspace: ${yamlPath}`);
  }

  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(yamlPath, YAML);
  fs.mkdirSync(path.join(root, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(root, "skills"), { recursive: true });

  const gi = path.join(root, ".gitignore");
  if (!pathExists(gi)) {
    fs.writeFileSync(gi, GITIGNORE);
  } else {
    const cur = fs.readFileSync(gi, "utf8");
    if (!cur.split(/\r?\n/).includes("dist/")) {
      fs.appendFileSync(gi, cur.endsWith("\n") ? "dist/\n" : "\ndist/\n");
    }
  }

  return root;
}

export async function initCommand(args) {
  const dir = args[0] || process.cwd();
  const root = initWorkspace(dir);
  console.log(`initialized ${root}`);
  return root;
}
