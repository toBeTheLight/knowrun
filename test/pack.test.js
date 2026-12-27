import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { buildCommand } from "../cli/build.js";
import { expandPackManifest } from "../cli/pack.js";
import { fixtureWorkspace, tmpDir, write } from "./helpers.js";

function hasZip() {
  try {
    if (process.platform === "win32") execFileSync("tar.exe", ["--version"], { stdio: "ignore" });
    else execFileSync("zip", ["-h"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const zipOk = hasZip();

function listArchive(file) {
  return process.platform === "win32" ? execFileSync("tar.exe", ["-tf", file], { encoding: "utf8" })
    : execFileSync("unzip", ["-l", file], { encoding: "utf8" });
}

test("expandPackManifest respects directory entries", () => {
  const root = tmpDir();
  write(path.join(root, "SKILL.md"), "# x\n");
  write(path.join(root, "references", "a.md"), "# a\n");
  write(path.join(root, "dev", "secret.md"), "# no\n");
  const list = expandPackManifest(root, ["SKILL.md", "references/"]);
  assert.deepEqual(list, ["SKILL.md", "references/a.md"]);
});

test("build skips zip by default when pack is not configured", async () => {
  const root = fixtureWorkspace();
  await buildCommand(["--all"], root);
  assert.ok(fs.existsSync(path.join(root, "dist", "alarm", "SKILL.md")));
  assert.equal(fs.existsSync(path.join(root, "dist", "alarm.zip")), false);
});

test("pack: true writes zip from .publishfiles", { skip: !zipOk && "zip CLI missing" }, async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "knowrun.yaml"),
    `skills:
  alarm:
    pack: true
`,
  );
  write(
    path.join(root, "skills", "alarm", ".publishfiles"),
    `SKILL.md
references/
`,
  );
  write(path.join(root, "skills", "alarm", "references", "extra.md"), "# extra\n");
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: pack
---
See [extra](references/extra.md).
`,
  );
  await buildCommand(["--all"], root);
  const zipPath = path.join(root, "dist", "alarm.zip");
  assert.ok(fs.existsSync(zipPath));
  const listing = listArchive(zipPath);
  assert.match(listing, /SKILL\.md/);
  assert.match(listing, /references\/extra\.md/);
  assert.doesNotMatch(listing, /dev\//);
});

test("pack prepack runs before zip", { skip: !zipOk && "zip CLI missing" }, async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "knowrun.yaml"),
    `skills:
  alarm:
    pack:
      prepack: echo stamped > PACK_STAMP.txt
      files:
        - SKILL.md
        - PACK_STAMP.txt
`,
  );
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: prepack
---
# alarm
`,
  );
  await buildCommand(["--all"], root);
  const zipPath = path.join(root, "dist", "alarm.zip");
  const listing = listArchive(zipPath);
  assert.match(listing, /PACK_STAMP\.txt/);
});

test("pack: false skips zip", async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "knowrun.yaml"),
    `skills:
  alarm:
    pack: false
`,
  );
  await buildCommand(["--all"], root);
  assert.equal(fs.existsSync(path.join(root, "dist", "alarm.zip")), false);
});
