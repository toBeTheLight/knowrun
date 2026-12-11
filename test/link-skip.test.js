import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { linkCommand } from "../src/link.js";
import { fixtureWorkspace, tmpDir, write } from "./helpers.js";

test("bulk link skips skills with link: false", async () => {
  const root = fixtureWorkspace();
  const linkRoot = tmpDir("knowrun-link-");
  write(
    path.join(root, "knowrun.yaml"),
    `linkRoot: ${linkRoot}
skills:
  alarm:
    link: false
`,
  );
  const results = await linkCommand([], root);
  assert.equal(results.length, 1);
  assert.equal(results[0].action, "skipped");
  assert.equal(fs.existsSync(path.join(linkRoot, "alarm")), false);
});

test("explicit link still links when link: false", async () => {
  const root = fixtureWorkspace();
  const linkRoot = tmpDir("knowrun-link-");
  write(
    path.join(root, "knowrun.yaml"),
    `linkRoot: ${linkRoot}
skills:
  alarm:
    link: false
`,
  );
  const results = await linkCommand(["alarm"], root);
  assert.equal(results[0].action, "linked");
  assert.ok(fs.lstatSync(path.join(linkRoot, "alarm")).isSymbolicLink());
});