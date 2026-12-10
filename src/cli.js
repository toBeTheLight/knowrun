import { initCommand } from "./init.js";
import { buildCommand } from "./build.js";
import { linkCommand, unlinkCommand } from "./link.js";
import { statusCommand } from "./status.js";

const HELP = `skillwork — workspace CLI for Agent Skills

Usage:
  skillwork init [dir]
  skillwork build [--all] [name...]
  skillwork link [name...]
  skillwork unlink [name...]
  skillwork status

Develop against source (skills/<name>). build writes a self-contained
package to dist/<name> (or the per-skill dist in skillwork.yaml).
link symlinks source skills into ~/.agents/skills.
`;

export async function main(argv) {
  const [cmd, ...args] = argv;
  if (!cmd || cmd === "-h" || cmd === "--help" || cmd === "help") {
    console.log(HELP.trim());
    return;
  }
  if (cmd === "-v" || cmd === "--version" || cmd === "version") {
    console.log("0.1.0");
    return;
  }

  switch (cmd) {
    case "init":
      return initCommand(args);
    case "build":
      return buildCommand(args);
    case "link":
      return linkCommand(args);
    case "unlink":
      return unlinkCommand(args);
    case "status":
      return statusCommand(args);
    default:
      throw new Error(`Unknown command: ${cmd}\n\n${HELP}`);
  }
}
