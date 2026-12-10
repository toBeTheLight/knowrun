import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { linkCommand, unlinkCommand } from "../src/link.js";
import { fixtureWorkspace, tmpDir, write } from "./helpers.js";

test("link creates a symlink and refuses to overwrite files", async () => {
  const root = fixtureWorkspace();
  const linkRoot = tmpDir("skillwork-link-");
  write(path.join(root, "skillwork.yaml"), `linkRoot: ${linkRoot}\n`);

  const first = await linkCommand([], root);
  assert.equal(first[0].action, "linked");
  const dest = path.join(linkRoot, "alarm");
  assert.ok(fs.lstatSync(dest).isSymbolicLink());
  assert.equal(fs.realpathSync(dest), fs.realpathSync(path.join(root, "skills", "alarm")));

  const again = await linkCommand(["alarm"], root);
  assert.equal(again[0].action, "exists");

  fs.unlinkSync(dest);
  fs.writeFileSync(dest, "not a link");
  await assert.rejects(() => linkCommand(["alarm"], root), /Refusing to overwrite/);
});

test("unlink only removes our symlink", async () => {
  const root = fixtureWorkspace();
  const linkRoot = tmpDir("skillwork-link-");
  write(path.join(root, "skillwork.yaml"), `linkRoot: ${linkRoot}\n`);
  await linkCommand(["alarm"], root);
  const result = await unlinkCommand(["alarm"], root);
  assert.equal(result[0].action, "unlinked");
  assert.equal(fs.existsSync(path.join(linkRoot, "alarm")), false);
});
