import { initCommand } from "./init.js";
import { buildCommand } from "./build.js";
import { linkCommand, unlinkCommand } from "./link.js";
import { statusCommand } from "./status.js";

const HELP = `knowrun — a knowledge workspace that skills can run

Usage:
  knowrun init [dir]
  knowrun build [--all] [name...]
  knowrun link [name...]
  knowrun unlink [name...]
  knowrun status

The workspace is a knowledge base. Put docs in any folder you like.
Skills reference them; build bundles each skill so that knowledge can run.
Develop against source (skills/<name>). link points ~/.agents/skills at source.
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
