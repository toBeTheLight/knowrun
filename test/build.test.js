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
  assert.ok(fs.existsSync(path.join(root, "skillwork.lock")));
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
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "references", "ops-rules.md")));
  const owned = fs.readFileSync(path.join(root, "dist", "alarm", "references", "rules.md"), "utf8");
  assert.match(owned, /skill-owned/);
  const conditions = fs.readFileSync(path.join(root, "dist", "alarm", "references", "conditions.md"), "utf8");
  assert.match(conditions, /ops-rules\.md/);
});

test("build fails on path outside knowledge/scripts/skill", async () => {
  const root = fixtureWorkspace();
  write(path.join(root, "outside.md"), "nope\n");
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: bad link
---
See [outside](../../outside.md).
`,
  );
  await assert.rejects(() => buildCommand(["--all"], root), /outside knowledge/);
});
