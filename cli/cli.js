import { initCommand } from "./init.js";
import { buildCommand } from "./build.js";
import { linkCommand, unlinkCommand } from "./link.js";
import { statusCommand } from "./status.js";
import { setup } from "./setup.js";

const HELP = `knowrun — a knowledge workspace that skills can run

Usage:
  knowrun init [dir]
  knowrun build [--all] [name...]
  knowrun link [name...]
  knowrun unlink [name...]
  knowrun status
  knowrun setup [dir]              Install the workspace-local knowrun-project skill
  knowrun project --help           Track tickets, deliveries and review
  knowrun studio [dir ...]         Open the local project dashboard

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
    console.log("0.2.0");
    return;
  }

  switch (cmd) {
    case "setup":
      if (args.length > 1 || args[0]?.startsWith("-")) throw new Error("Usage: knowrun setup [dir]");
      console.log("Project skill ready in " + setup(args[0]));
      return;
    case "project":
      return (await import("../harness/knowrun-project/scripts/project.mjs")).main(args);
    case "studio":
      return (await import("../studio/server.mjs")).main(args);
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
