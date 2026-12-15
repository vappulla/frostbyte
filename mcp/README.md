# Frostbyte ⇄ AI agent connector

Let your AI assistant update Frostbyte while you work together. When you finish your resume with its help, it checks the task off. When you say "I just applied to Figma", it logs the application. Ask "what's left today?" and it reads your dashboard.

It's a tiny server for **[MCP](https://modelcontextprotocol.io)**, the open standard most AI tools support. It has **zero dependencies** (Node 18+), everything runs on your computer, and it's free.

## Works with

| Agent | How to add Frostbyte |
|---|---|
| **Claude Code** | `claude mcp add frostbyte -- node "/path/to/frostbyte/mcp/frostbyte-mcp.mjs"` |
| **Codex** (OpenAI, CLI + IDE) | `codex mcp add frostbyte -- node "/path/to/…/frostbyte-mcp.mjs"` |
| **Gemini CLI** (Google) | `gemini mcp add frostbyte node "/path/to/…/frostbyte-mcp.mjs"` |
| **Claude Desktop** | Settings → Developer → Edit Config → add to `mcpServers` |
| **Cursor** | `~/.cursor/mcp.json` → add to `mcpServers` |
| **Windsurf** | `~/.codeium/windsurf/mcp_config.json` → add to `mcpServers` |
| **VS Code / GitHub Copilot** | `.vscode/mcp.json` → add to `servers` |
| Cline, Zed, Goose, other MCP clients | Same command + args as above |
| **Anything else** (scripts, Shortcuts, n8n, your own agent) | The local HTTP API below |

Run `node mcp/frostbyte-mcp.mjs --setup` and it prints every one of these with your real path filled in.

> **ChatGPT on the web** only connects to MCP servers hosted on the internet over HTTPS, not to local programs on your computer. Use **Codex** for OpenAI models instead, which runs MCP servers locally.

## Setup (about 2 minutes)

1. Install [Node.js](https://nodejs.org) 18 or newer.
2. In the Frostbyte folder run `node mcp/frostbyte-mcp.mjs --setup`. It prints your **connection code** and the line or config for each agent.
3. Add it to your agent, then restart the agent.
4. In Frostbyte, go to **Settings → Connect an AI agent**, paste the code, and switch on **Sync with my agent**. Chrome asks once for permission to reach the local connector.

You can connect several agents at once. They share one queue, and every change is labeled with the agent that made it (🤖 Claude, 🤖 Cursor, 🤖 Gemini…).

## How it works

```
Claude / Codex / Gemini / Cursor / Copilot …
        │  MCP (stdio)
        ▼
frostbyte-mcp.mjs ──── queue on 127.0.0.1:47613 (needs your secret connection code)
        ▲                       ▲
        │                       └── any script via the HTTP API
        │  polls every 30s, applies changes, sends back a snapshot
Frostbyte Chrome extension (background service worker)
```

## Tools the agent gets

| Tool | What it does |
|---|---|
| `get_today` | Reads habits, tasks, goals, recent applications and follow-ups due |
| `add_task` | Adds a task (optional priority/date) |
| `complete_task` | Checks off the closest matching task or habit (or logs it as done) |
| `log_application` | Adds or updates a job application, with a follow-up set 7 days later |
| `update_application` | Moves an application to a new stage (interview, offer…) |
| `update_goal` | Adds progress to a goal (e.g. +3 coding problems) |
| `add_habit` | Adds a daily habit |

## Local HTTP API (no MCP needed)

While the connector is running, any program on your computer can send changes. Every request needs the header `X-Frostbyte-Token: <your code>`.

```bash
TOKEN=$(cat ~/.frostbyte/token)

# add a task
curl -H "X-Frostbyte-Token: $TOKEN" -H "Content-Type: application/json" \
     -d '{"op":{"type":"addTask","title":"Prep for interview","priority":"high","agent":"My script"}}' \
     http://127.0.0.1:47613/op

# read the latest dashboard snapshot
curl -H "X-Frostbyte-Token: $TOKEN" http://127.0.0.1:47613/snapshot
```

| `op.type` | Fields |
|---|---|
| `addTask` | `title`, `priority` (high/med/low), `date` (YYYY-MM-DD) |
| `complete` | `title` |
| `addJob` | `company`, `role`, `status`, `link`, `location`, `salary`, `notes` |
| `jobStatus` | `company`, `role`, `status` |
| `goal` | `title`, `delta` or `set` |
| `addHabit` | `title`, `emoji` |

Add `"agent": "Name"` to label where the change came from. Anything else is rejected.

## Notes

- Chrome needs to be open for changes to arrive (they wait in the queue until it is).
- The queue and your code live in `~/.frostbyte/`. Delete that folder to reset the code.
- Port busy? Set `FROSTBYTE_PORT` in your agent's MCP `env` and use the same port in Frostbyte settings.
