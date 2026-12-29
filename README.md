# overseer-nvim-mcp

An [MCP](https://modelcontextprotocol.io) server that lets a coding agent use
[overseer.nvim](https://github.com/stevearc/overseer.nvim) the way you do. It can
list, run, tail, restart, stop and dispose tasks.

![An agent starts a slow test run as an overseer task and follows it in the background; it answers another question while the run shows in the task list, then reports the failure when the task ends](https://raw.githubusercontent.com/impossiblecode/overseer-nvim-mcp/main/.github/demo-background-wait.gif)

[![npm](https://img.shields.io/npm/v/overseer-nvim-mcp)](https://www.npmjs.com/package/overseer-nvim-mcp)
[![CI](https://github.com/impossiblecode/overseer-nvim-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/impossiblecode/overseer-nvim-mcp/actions/workflows/ci.yml)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Glama score](https://glama.ai/mcp/servers/impossiblecode/overseer-nvim-mcp/badges/score.svg)](https://glama.ai/mcp/servers/impossiblecode/overseer-nvim-mcp)

## Why

When an agent starts a dev server in its own shell, you can't see it in your task
list or stop it from there, and its processes can keep running after the session
ends.

With this server, the agent starts long-running commands as overseer tasks. They
show up in your list and you can stop them like any other task. The agent can
also keep working while a task runs and be told when it ends.

> [!WARNING]
> Commands an agent starts with `overseer_run` run with your permissions, same as
> anything you type in a terminal. Keep your client's approval prompts on for it,
> unless you're fine with the agent running anything.

## Requirements

- Neovim with [overseer.nvim](https://github.com/stevearc/overseer.nvim)
  (tested against `v2.1.0`)
- Node 24 or newer. On Node 22, install `overseer-nvim-mcp@0.3.1`, the last
  version that supports it.
- An MCP client running **inside** a Neovim terminal buffer

## Install

Your MCP client starts the server with this command:

```
npx -y overseer-nvim-mcp
```

Run the client **inside a Neovim terminal buffer**. Neovim sets `$NVIM` there, and
the server uses it to find your editor. Restart the client after adding the
server so the tools load.

If the tools don't appear, `$NVIM` probably didn't reach the server. Some clients
don't pass their environment on to MCP servers, and without `$NVIM` the server
registers no tools. The sections below show the extra setting where a client
needs one.

<details>
<summary>Claude Code</summary>

```
claude mcp add overseer -- npx -y overseer-nvim-mcp
```

</details>

<details>
<summary>Codex CLI</summary>

```
codex mcp add overseer -- npx -y overseer-nvim-mcp
```

Then add one line to the generated block in `~/.codex/config.toml`:

```toml
[mcp_servers.overseer]
command = "npx"
args = ["-y", "overseer-nvim-mcp"]
env_vars = ["NVIM"]
```

The `env_vars` line is required. Codex only passes a fixed list of variables to
MCP servers (`HOME`, `PATH`, `TERM` and a few more), and `$NVIM` isn't one of them.

Codex also needs to be told to use the server. See
[Getting your agent to actually use it](#getting-your-agent-to-actually-use-it).

</details>

<details>
<summary>Antigravity CLI</summary>

In `~/.gemini/config/mcp_config.json`:

```json
{
  "mcpServers": {
    "overseer": {
      "command": "npx",
      "args": ["-y", "overseer-nvim-mcp"]
    }
  }
}
```

To add it to one project only, put the same JSON in `.agents/mcp_config.json` in
that project.

</details>

<details>
<summary>Gemini CLI</summary>

```
gemini mcp add overseer npx -y overseer-nvim-mcp
```

Or in `settings.json`:

```json
{
  "mcpServers": {
    "overseer": {
      "command": "npx",
      "args": ["-y", "overseer-nvim-mcp"]
    }
  }
}
```

</details>

<details>
<summary>opencode</summary>

In `opencode.json`:

```json
{
  "mcp": {
    "overseer": {
      "type": "local",
      "command": ["npx", "-y", "overseer-nvim-mcp"]
    }
  }
}
```

</details>

<details>
<summary>mcphub.nvim (codecompanion.nvim, avante.nvim)</summary>

In mcphub's servers config:

```json
{
  "mcpServers": {
    "overseer": {
      "command": "npx",
      "args": ["-y", "overseer-nvim-mcp"],
      "env": { "NVIM": "${NVIM}" }
    }
  }
}
```

The `env` block is required because mcp-hub doesn't pass its environment to the
servers it starts. The server controls the Neovim instance that started the hub.
If the hub was started outside Neovim, mcp-hub shows this server as disconnected
with `Variable 'NVIM' not found`.

</details>

### Using with LazyVim

LazyVim ships an [overseer.nvim extra](https://www.lazyvim.org/extras/editor/overseer).
Enable it with `:LazyExtras` (select `editor.overseer`), restart Neovim, then
add the server to your MCP client as above. It works with the overseer
configuration you already have.

## Tools

| Tool | Purpose |
|------|---------|
| `overseer_list_tasks` | List tasks with id, name, status, `exit_code`, `cmd`, `cwd`, timings and `origin` |
| `overseer_list_templates` | List the templates available in a directory (npm, go-task, make, just, VS Code) |
| `overseer_run` | Start a command (`cmd`) or a template (`template` and `params`). `wait` or `match` follows it in the background |
| `overseer_wait` | Follow a task the agent didn't start, until it ends or prints a matching line |
| `overseer_tail` | Read a task's output and status. Can wait a short time for a matching line |
| `overseer_restart` | Restart a task. Takes `wait` and `match` too |
| `overseer_stop` | Stop a running task |
| `overseer_dispose` | Stop a task and remove it from the list |

The agent can refer to a task by its id or by part of its name, so `"dev"` works
if only one task matches.

Use `overseer_run` for commands that take a while: dev servers, file watchers,
slow builds and test suites. Quick commands are better run in the agent's normal
shell, which returns their output directly.

## Following a task in the background

With `wait: true`, `overseer_run` starts the task and lets the agent carry on. You
can keep talking to it while the task runs. When the task ends, the agent gets the
exit code, the last lines of output and any diagnostics overseer parsed:

```
overseer_run  { cmd: [...], name: "tests", wait: true }   ->  background task

MCP task completed:
status=FAILURE exit_code=1 total=42 from=23 waited=exited
...
```

The agent is also told if the task is stopped, restarted or disposed.

For a dev server, which doesn't end, use `match` with a pattern for its ready
line. The agent is told when the line appears, and the dev server keeps running.
If the dev server exits first, the agent is told that instead.

This needs a client that supports MCP tasks, such as Claude Code. Other clients
can use the [`wait` command](#the-wait-command).

## Getting your agent to actually use it

The server sends the client instructions that tell the agent when to use overseer.
What happens to them depends on the client:

- **Claude Code** passes them to the model.
- **Copilot CLI** passes them on for servers you allow
  (`--allow-all-mcp-server-instructions` in scripted runs).
- **Codex CLI** shows the model the tools but not the instructions
  ([open issue](https://github.com/openai/codex/issues/29146)). If you ask it to
  "start the dev server", it runs `npm run dev` in its own shell.
- **Antigravity CLI** saves them to a file that the model can look up. In our tests
  with version 1.6.5, it used overseer without being told to.

With Codex, you can name overseer in the prompt: "start the dev server in
overseer". To avoid repeating that, add the text below to your project's
`AGENTS.md`. If another client keeps using its own shell, add it to that client's
context file, such as `CLAUDE.md` or `GEMINI.md`.

```markdown
## Long-running commands

Use `overseer_run`, not your shell, for dev servers, file watchers and commands
that take several minutes. That way I can see them in my task list and stop them
myself. Before starting one, check `overseer_list_templates`. If the repo has a
matching template, run it by name.

To find out when a task ends, pass `wait: true` instead of checking it
repeatedly. For a dev server, pass `match` with a pattern for its ready line.

Run everything else in your normal shell, including a build or a single test run,
even if the repo has a template for it.
```

If the agent still uses its shell, you can block specific commands with a
`PreToolUse` hook. This example is for Claude Code. Start with a few patterns and
add more as you need them, so it doesn't block commands you want in the shell.

```bash
#!/usr/bin/env bash
# ~/.claude/hooks/prefer-overseer.sh: exit 2 blocks the call and shows stderr
# to the agent. Receives the tool call as JSON on stdin.
cmd=$(jq -r '.tool_input.command // ""')
case "$cmd" in
  *"vitest run"*) ;; # exits by itself
  *" --watch"*|*"vitest"*|*"npm run dev"*|*"pnpm dev"*|*"yarn dev"*)
    echo "This looks long-running. Use overseer_run so it lands in the task list and can be stopped." >&2
    exit 2
    ;;
esac
exit 0
```

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [{ "type": "command", "command": "~/.claude/hooks/prefer-overseer.sh" }]
      }
    ]
  }
}
```

## Your own tasks

The agent works in the same task list as you, so there are two safeguards:

- **Your running tasks need `force`.** Each task has an `origin`, either `agent` or
  `user`. `overseer_stop`, `overseer_restart` and `overseer_dispose` refuse to
  touch a running task you started unless the agent passes `force`. Finished tasks
  can be removed without it.
- **A partial name has to match only one task.** If it matches several, the call
  fails and lists them so the agent can choose one by id.

Tasks the agent started are removed from the list five minutes after they finish.
`dispose_timeout` changes the delay. With `dispose_require_view`, the countdown
only starts once you have opened the task's output.

## Templates

`overseer_list_templates` returns what overseer finds in the project: npm scripts,
Taskfile tasks, Makefile targets and so on. Many repos have none, so an empty list
is normal. The agent can still run any command with `cmd`.

```json
{
  "name": "just fixture-just-generate",
  "provider": "just",
  "desc": "Generate output for a language",
  "params": [{ "name": "lang", "type": "string", "required": true }],
  "running_task_id": 128
}
```

- `desc` is `null` when the provider has no description. npm and make never have
  one. Templates with a description are listed first.
- `params` are the template's arguments. If a required one is missing,
  `overseer_run` returns an error that names it. It won't open a prompt in your
  editor.
- `running_task_id` means a task with that name is already running, so the agent
  shouldn't start another. It only compares names, so it can miss a task that was
  started with `params`.

To search names and descriptions, pass `filter`. It helps in a large monorepo.

## Reading output

`overseer_tail` returns the last lines of a task's output. With `wait_for`, it
waits until a line matches a regex, the task exits or `timeout_ms` runs out. The
`waited` field says which one happened:

```
overseer_tail { task: 48, wait_for: "ready - listening" }

status=RUNNING total=5 from=1 waited=matched
compiling... 0
compiling... 1
compiling... 2
ready - listening on http://localhost:3000
GET /route-4 200
```

The conversation is blocked during this wait, so it's best for a few seconds. For
anything longer, [follow the task in the background](#following-a-task-in-the-background).
Neovim stays responsive in both cases.

To read only new output, pass the last `total` back as `since`:

```
overseer_tail { task: 48, since: 5 }

status=RUNNING total=9 from=6
GET /route-5 200
GET /route-6 200
GET /route-7 200
GET /route-8 200
```

`from` is the first line returned. If it's higher than `since + 1`, some lines were
missed in between.

`overseer_run` also waits briefly after starting a task, until it prints something
or exits. If the command has already failed by then, the call returns an error.
`settle_ms` sets the longest wait (1500 by default, `0` to turn it off).

## The `wait` command

For clients without MCP tasks, the package includes a command that waits for a
task:

```
overseer-nvim-mcp wait <task> [--match <regex>] [--lines <n>] [--timeout <secs>]
```

The agent runs it as a background shell command, if its shell tool supports that,
and gets the output when the task ends:

```
overseer_run  { cmd: [...], name: "wait demo" }   ->  { id: 114, status: RUNNING }
bash          overseer-nvim-mcp wait 114          (backgrounded)

status=SUCCESS exit_code=0 total=11 from=1 waited=exited
tick 1
...
all done
```

`<task>` is an id or part of a name. The command exits with the task's exit code,
`124` if it timed out or `125` if the wait itself failed. With `--match`, it
returns when a line matches.

With `npx`, `overseer-nvim-mcp` isn't on your `PATH`. The server's instructions
give the agent the full command to use.

## Slash commands and resources

The server adds two prompts, which clients can show as slash commands
(`/mcp__overseer__...` in Claude Code):

- **`directory_local_task`** helps you define a task for a project without npm
  scripts, a Makefile or a Taskfile. It uses overseer's `register_template` in a
  `.nvim.lua` file, and checks whether you already have that file and whether
  `exrc` is on. The new task appears after you restart Neovim and `:trust` the
  file.
- **`diagnose`** explains why overseer isn't showing the tasks you expect. It lists
  what each provider found, or why it found nothing:

  ```
  - `npm`: 11/11 available
  - `make`: 0/0 available - No Makefile found
  - `mise`: 0/0 available - Command "mise" not found
  ```

You can also attach these resources to a conversation:

- `overseer://tasks`: the whole task list as JSON
- `overseer://task/{id}/output`: one task's output and status

## How it works

Neovim sets `$NVIM` to the address of its RPC socket in every terminal it opens.
Your MCP client inherits that variable and passes it to this server, which uses it
to call overseer in your editor. Outside Neovim, the server starts without any
tools.

Task names, commands and paths are sent as data and never inserted into Lua code,
so they can't run as code in your editor.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Releases are automated with
release-please, so commits must follow
[Conventional Commits](https://www.conventionalcommits.org/).

## License

MIT © Miguel Angelo Sepulveda
