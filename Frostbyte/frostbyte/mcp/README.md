# Frostbyte ⇄ Claude connector

Let Claude update Frostbyte while you work together. When you finish your resume with Claude's help, it checks the task off. When you say "I just applied to Figma", it logs the application. Ask "what's left today?" and it reads your dashboard.

It's a tiny [MCP](https://modelcontextprotocol.io) server with **zero dependencies** (Node 18+). Everything runs on your computer. No accounts, and it costs nothing.

## How it works

```
Claude Desktop / Claude Code
        │  MCP (stdio)
        ▼
frostbyte-mcp.mjs ──── queue on 127.0.0.1:47613 (needs your secret connection code)
        ▲
        │  polls every 30s, applies changes, sends back a snapshot
Frostbyte Chrome extension (background service worker)
```

## Setup (about 2 minutes)

1. Install [Node.js](https://nodejs.org) 18 or newer.
2. In the Frostbyte folder, run:
   ```bash
   node mcp/frostbyte-mcp.mjs --setup
   ```
   It prints your **connection code** and the exact config to copy.
3. **Claude Desktop:** Settings → Developer → Edit Config, then paste the `frostbyte` entry under `mcpServers`. Restart Claude.
   **Claude Code:** run the `claude mcp add frostbyte -- node "…/frostbyte-mcp.mjs"` line it prints.
4. In Frostbyte, go to **Settings → Connect Claude**, paste the code, and switch on **Sync with Claude**. Chrome asks once for permission to reach the local connector.

## Tools Claude gets

| Tool | What it does |
|---|---|
| `get_today` | Reads habits, tasks, goals, recent applications and follow-ups due |
| `add_task` | Adds a task (optional priority/date) |
| `complete_task` | Checks off the closest matching task or habit (or logs it as done) |
| `log_application` | Adds or updates a job application, with a follow-up set 7 days later |
| `update_application` | Moves an application to a new stage (interview, offer, …) |
| `update_goal` | Adds progress to a goal (e.g. +3 coding problems) |
| `add_habit` | Adds a daily habit |

Changes made by Claude are tagged **🤖 Claude** in the dashboard and listed under *Recent changes from Claude*.

## Notes

- Chrome needs to be open for changes to arrive (they wait in the queue until it is).
- The queue and your code live in `~/.frostbyte/`. Delete that folder to reset the code.
- Port busy? Set `FROSTBYTE_PORT` in the Claude config `env` and use the same port in Frostbyte settings.
