import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { buildCommand } from "../src/build.js";
import { fixtureWorkspace, write } from "./helpers.js";

test("build copies shared files and rewrites paths", async () => {
  const root = fixtureWorkspace();
  const { built } = await buildCommand(["--all"], root);
  assert.deepEqual(built, ["alarm"]);

  const skillMd = fs.readFileSync(path.join(root, "dist", "alarm", "SKILL.md"), "utf8");
  assert.match(skillMd, /references\/conditions\.md/);
  assert.doesNotMatch(skillMd, /\.\.\/\.\.\/knowledge/);
  assert.match(skillMd, /scripts\/es-query\.sh/);
  assert.doesNotMatch(skillMd, /\.\.\/\.\.\/scripts/);

  const conditions = fs.readFileSync(path.join(root, "dist", "alarm", "references", "conditions.md"), "utf8");
  assert.match(conditions, /rules\.md/);
  assert.doesNotMatch(conditions, /ops\/rules\.md/);
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "references", "rules.md")));
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "references", "local.md")));
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "scripts", "es-query.sh")));
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "scripts", "lib", "http.sh")));
  assert.ok(fs.existsSync(path.join(root, "knowrun.lock")));
});

test("build is incremental until inputs change", async () => {
  const root = fixtureWorkspace();
  await buildCommand(["--all"], root);
  const first = await buildCommand([], root);
  assert.deepEqual(first.built, []);
  assert.deepEqual(first.skipped, ["alarm"]);

  write(path.join(root, "knowledge", "conditions.md"), "# Conditions\n\nupdated\n\nSee [rules](ops/rules.md).\n");
  const second = await buildCommand([], root);
  assert.deepEqual(second.built, ["alarm"]);
});

test("build renames colliding knowledge files", async () => {
  const root = fixtureWorkspace();
  write(path.join(root, "skills", "alarm", "references", "rules.md"), "# skill-owned rules\n");
  await buildCommand(["--all"], root);
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "references", "rules.md")));
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "references", "knowledge-ops-rules.md")));
  const owned = fs.readFileSync(path.join(root, "dist", "alarm", "references", "rules.md"), "utf8");
  assert.match(owned, /skill-owned/);
  const conditions = fs.readFileSync(path.join(root, "dist", "alarm", "references", "conditions.md"), "utf8");
  assert.match(conditions, /knowledge-ops-rules\.md/);
});

test("build follows knowledge in a custom folder name", async () => {
  const root = fixtureWorkspace();
  write(path.join(root, "知识库", "mofang", "note.md"), "# note\n");
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: custom knowledge folder
---
Read [note](../../知识库/mofang/note.md).
`,
  );
  await buildCommand(["--all"], root);
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "references", "note.md")));
  const skillMd = fs.readFileSync(path.join(root, "dist", "alarm", "SKILL.md"), "utf8");
  assert.match(skillMd, /references\/note\.md/);
});

test("build fails on path outside the workspace", async () => {
  const root = fixtureWorkspace();
  const escape = path.join(path.dirname(root), "escape.md");
  write(escape, "nope\n");
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: bad link
---
See [outside](../../../escape.md).
`,
  );
  await assert.rejects(() => buildCommand(["--all"], root), /outside the workspace/);
});

test("build ignores slash tokens in fenced prose", async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: prose slash
---

\`\`\`text
Jenkins / ZFlow probe once
\`\`\`
`,
  );
  await buildCommand(["--all"], root);
});

test("build keeps ./ prefix on same-directory ESM imports", async () => {
  const root = fixtureWorkspace();
  write(path.join(root, "skills", "alarm", "dev", "lib.mjs"), "export const x = 1;\n");
  write(
    path.join(root, "skills", "alarm", "dev", "run.test.mjs"),
    `import { x } from './lib.mjs';\nif (x !== 1) throw new Error('bad');\n`,
  );
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: esm import
---
# alarm
`,
  );
  await buildCommand(["--all"], root);
  const built = fs.readFileSync(path.join(root, "dist", "alarm", "dev", "run.test.mjs"), "utf8");
  assert.match(built, /from ['"]\.\/lib\.mjs['"]/);
});

test("build does not bundle workspace AGENTS.md", async () => {
  const root = fixtureWorkspace();
  write(path.join(root, "AGENTS.md"), "# project agents\n");
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: agents
---
See [agents](../../AGENTS.md).
`,
  );
  await assert.rejects(() => buildCommand(["--all"], root), /reserved path/);
});
