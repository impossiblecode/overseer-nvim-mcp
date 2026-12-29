import { accessSync, constants } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import pkg from "../package.json" with { type: "json" };
import { insideNvim } from "./nvim.ts";
import { registerPrompts } from "./prompts.ts";
import { registerResources } from "./resources.ts";
import { registerTools } from "./tools.ts";
import { registerTaskHandlers, TASKS_EXTENSION } from "./wait-task.ts";

/**
 * The node binary as it was launched. execPath has its symlinks resolved, so it
 * can point into a versioned install dir that an upgrade removes while the
 * server is still running. A bare argv0 gets the same PATH lookup the spawn did.
 */
export function nodeCommand(
  argv0: string,
  execPath: string,
  path: string,
  isExecutable: (p: string) => boolean,
): string {
  if (isAbsolute(argv0)) return argv0;
  if (!argv0.includes("/")) {
    for (const dir of path.split(delimiter)) {
      if (dir === "") continue;
      const candidate = join(dir, argv0);
      if (isExecutable(candidate)) return candidate;
    }
  }
  return execPath;
}

function isExecutable(p: string): boolean {
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/**
 * Command line for our own `wait` CLI. Under `npx -y overseer-nvim-mcp` the bin
 * name isn't on PATH, but argv[1] is always the script being run.
 */
const WAIT_CMD =
  process.argv[1] === undefined
    ? "overseer-nvim-mcp"
    : `${nodeCommand(process.argv0, process.execPath, process.env.PATH ?? "", isExecutable)} ${process.argv[1]}`;

/**
 * Returned in the initialize result; clients put it in the agent's system
 * prompt. Says when to reach for the server at all, which no single tool
 * description can.
 */
export const INSTRUCTIONS = `Long-running commands belong in overseer, not the shell.

Start dev servers, file watchers, --watch test runs, and builds or test runs
long enough that you would otherwise wait on them, with overseer_run. They
then appear in the user's own task list, the user can stop them from it, and
their process trees are torn down properly rather than orphaned when the session
ends. A command started in your shell tool has none of that, and the user cannot
see it at all.

Short commands that exit on their own stay on the shell: their output is
in-band there, which is what you want. Do not route a two-second build through
start-then-poll.

Before starting anything, call overseer_list_templates. If the repo declares a task
that matches, run it by name instead of reconstructing the command. If an entry
already has running_task_id, the user has it running; tail that rather than
starting a second one on top of it.

Do not poll in a loop. To be told when a task you start ends, pass wait: true
to overseer_run (or overseer_restart); for a dev server, pass match with a
pattern for its ready line instead. Where your client supports MCP tasks, the
call returns a task that runs in the background, and its result arrives when
the overseer task exits, fails, is stopped, restarted or disposed, or when
match appears. Cancelling that task stops the overseer task. For a task you did
not start, overseer_wait does the same and leaves the task running when
cancelled. For a wait of a few seconds, overseer_tail's wait_for is simpler,
but it holds up the conversation for as long as it waits.

Where your client does not support MCP tasks, these calls return at once with
this command, which you run as a BACKGROUND shell command if your shell tool
has one:

  ${WAIT_CMD} wait <task> [--match <regex>] [--lines <n>] [--timeout <secs>]

It blocks outside the conversation, prints the task's last 20 output lines when
it finishes (more with --lines), and exits with the task's own exit code (124
if it timed out). <task> is an id or a name substring, the same selector the
tools take. With --match it returns on a matching output line instead of on
exit, which is how you wait for a dev server to come up without waiting for it
to end.

Tasks run in a terminal, so a command that uses a pager there (git log, gh run
view) opens it and waits for a keypress: the task stays RUNNING and a wait on
it never ends. Turn the pager off by starting cmd with
"env", "PAGER=cat", "GIT_PAGER=cat", "GH_PAGER=cat".

A raw cmd is a one-off: it lasts for this session and the user cannot run it
again without you. If the user wants a task that persists, and no runner entry
suits, register it directory-locally instead: require("overseer").
register_template in a .nvim.lua at the project root, scoped with
condition = { dir = vim.fn.getcwd() }. It needs vim.o.exrc = true, nvim will
prompt them to :trust the file, and it will NOT appear until nvim restarts,
because the provider list is memoized on runtimepath and a late
register_template is silently ignored. Do not read that absence as a failed edit
and do not retry it.

If overseer_list_templates comes back empty, or a task's output looks blank, the
causes are enumerated in the diagnose prompt; tell the user to run it rather
than guessing. Chief among them: the npm provider searches upward and prefers
the nearest package.json that has a lockfile, so in a monorepo you can silently
get the wrong package's scripts.

The task list is shared with the user. Tasks you started have origin "agent";
clean up only those.`;

/**
 * Build the server. When not inside nvim ($NVIM unset), register nothing:
 * the server exists but exposes no tools, so non-nvim sessions see nothing.
 * `onRegister` lets tests see which tools were registered.
 */
export function buildServer(onRegister?: (name: string) => void): McpServer {
  const inside = insideNvim();
  const server = new McpServer(
    { name: "overseer", version: pkg.version },
    // Withheld outside nvim for the same reason the tools are: a session that
    // gets no tools should not be told how to use them.
    inside
      ? {
          instructions: INSTRUCTIONS,
          capabilities: { extensions: { [TASKS_EXTENSION]: {} } },
        }
      : undefined,
  );
  if (inside) {
    if (onRegister) {
      const orig = server.registerTool.bind(server);
      server.registerTool = (name: string, ...rest: unknown[]) => {
        onRegister(name);
        return orig(name, ...(rest as [never, never]));
      };
    }
    registerTools(server, WAIT_CMD);
    registerTaskHandlers(server);
    // Prompts and resources are gated with the tools: outside nvim there is
    // nothing to describe and nothing to read.
    registerPrompts(server);
    registerResources(server);
  }
  return server;
}
