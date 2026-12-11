import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { initWorkspace } from "../src/init.js";
import { tmpDir } from "./helpers.js";

test("init creates workspace files", () => {
  const root = tmpDir();
  initWorkspace(root);
  assert.ok(fs.existsSync(path.join(root, "knowrun.yaml")));
  assert.equal(fs.existsSync(path.join(root, "knowledge")), false);
  assert.ok(fs.existsSync(path.join(root, "scripts")));
  assert.ok(fs.existsSync(path.join(root, "skills")));
  const gi = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
  assert.match(gi, /^dist\/$/m);
});

test("init refuses to run twice", () => {
  const root = tmpDir();
  initWorkspace(root);
  assert.throws(() => initWorkspace(root), /Already a knowrun workspace/);
});
