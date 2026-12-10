import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { initWorkspace } from "../src/init.js";

export function tmpDir(prefix = "skillwork-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

export function fixtureWorkspace() {
  const root = tmpDir();
  initWorkspace(root);
  write(
    path.join(root, "knowledge", "conditions.md"),
    "# Conditions\n\nSee [rules](ops/rules.md).\n",
  );
  write(path.join(root, "knowledge", "ops", "rules.md"), "# Rules\n\nDo not copy this table elsewhere.\n");
  write(
    path.join(root, "scripts", "es-query.sh"),
    `#!/bin/bash
source ./lib/http.sh
echo query
`,
  );
  write(path.join(root, "scripts", "lib", "http.sh"), "#!/bin/bash\n# http helpers\n");
  write(
    path.join(root, "skills", "alarm", "SKILL.md"),
    `---
name: alarm
description: Analyze an alarm using shared log query.
---

Read [conditions](../../knowledge/conditions.md).

\`\`\`bash
../../scripts/es-query.sh --app demo
\`\`\`
`,
  );
  write(path.join(root, "skills", "alarm", "references", "local.md"), "# Local notes\n");
  return root;
}
