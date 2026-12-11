import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { buildCommand } from "../src/build.js";
import { fixtureWorkspace, write } from "./helpers.js";

test("build ignores API ellipsis paths in reference docs", async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "skills", "alarm", "references", "jenkins.md"),
    `# Jenkins

\`\`\`text
GET  .../{n}/consoleText        → 302
POST .../{n}/logText/progressiveText  → 200
\`\`\`
`,
  );
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: jenkins refs
---
See [jenkins](references/jenkins.md).
`,
  );
  await buildCommand(["--all"], root);
});

test("build ignores skill-root scripts/ mentions in prose", async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: prose scripts path
---

Run \`scripts/cred.sh\` via cred helper.

\`\`\`text
└── scripts/      # optional per workflow
\`\`\`
`,
  );
  await buildCommand(["--all"], root);
});

test("build ignores ./gradlew examples in fenced markdown", async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: gradle example
---

\`\`\`markdown
- 编译：<如 ./gradlew :core:compileJava>
\`\`\`
`,
  );
  await buildCommand(["--all"], root);
});

test("build resolves require without extension under skill scripts", async () => {
  const root = fixtureWorkspace();
  write(path.join(root, "skills", "alarm", "scripts", "lib.js"), "module.exports = {};\n");
  write(
    path.join(root, "skills", "alarm", "scripts", "main.js"),
    `const lib = require('./lib');
module.exports = lib;
`,
  );
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: js require
---

\`\`\`bash
node scripts/main.js
\`\`\`
`,
  );
  await buildCommand(["--all"], root);
});

test("build ignores markdown links inside inline code", async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "skills", "alarm", "references", "note.md"),
    `Example only: \`![img](./assets/xxx.png)\` in wiki exports.\n`,
  );
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: inline code link
---
See [note](references/note.md).
`,
  );
  await buildCommand(["--all"], root);
});

test("build does not scan dev-only tree for dependency graph", async () => {
  const root = fixtureWorkspace();
  write(
    path.join(root, "skills", "alarm", "dev", "tool", "cli.js"),
    `const x = require('./missing-module');
`,
  );
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: dev skip
---
# alarm
`,
  );
  await buildCommand(["--all"], root);
});