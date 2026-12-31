---
name: manual
description: How to set up bots, groups and their rules, and how to create or add skills, MCP servers and plugins for bots and choose which bots get them. Load it first whenever the user asks for any of that; it says which files to change, so there is no need to look for them.
---

# Bot mode settings

Everything is a file under `~/.config/opencode-bots` (under `$XDG_CONFIG_HOME` instead of `~/.config` if the
user set it). Change the files with your usual
tools, only when the user asks, naming them by their full path. Changes apply from the next message.

| File | What it is |
|---|---|
| `bots/<id>/bot.json` | A bot's settings |
| `bots/<id>/SOUL.md` | Its identity: who it is, priorities, limits and tone |
| `bots/<id>/MEMORY.md` | A few lines it must always have; add only when the user asks. With `"review"` on, rewritten daily, the version before kept in `MEMORY.previous.md` |
| `groups/<id>/group.json`, `AGENTS.md` | A group's name and tools, and the rules of its bots |
| `common/common.json`, `AGENTS.md` | Tools and rules of every bot, and `"compaction"`: the percentage of the context at which chats are summarized (60). `"review": true` rewrites each bot's `MEMORY.md` daily from its conversations (off), with `"reviewModel": { "providerID", "id" }` or else each bot's model |
| `skills/<name>/SKILL.md` | A skill for bots |
| `plugins/` | A plugin for bots: a `.ts` or `.js` file, or a folder |
| `opencode.json` | The MCP servers of bots, under `mcp.servers` as in OpenCode, and plugins from npm or Git, under `plugins` |

Never edit a bot's `opencode.json`: it is generated.

## `bot.json`

Only `name` is required; leave out what keeps its default.

```json
{
  "name": "Finance",
  "description": "Invoices and budgets. Other bots read this to know whom to turn to.",
  "model": { "providerID": "anthropic", "id": "claude-sonnet" },
  "group": "company",
  "workdir": "/absolute/path/it/works/in",
  "tools": { "skills": ["/path/to/skill"], "connectors": ["name"], "plugins": ["/path/or/package"] },
  "without": { "skills": [] }
}
```

- `group`: a group's folder name. `tools` gives, `without` takes out what comes from its group or from all;
  a skill is named by its folder's full path, a connector by its name, a plugin by its folder or package. `group.json` and
  `common.json` take `tools` too.
- `workdir`: the folder where the bot starts working; absent, its own. The bot always has the skills in that folder's
  `.opencode/skills`, `.agents/skills` and `.claude/skills`: they are not listed in `tools` and cannot be taken out.
  It also always receives that folder's `AGENTS.md` (or `CLAUDE.md`), and only that one.
- Engram needs no setting: a bot that receives the `engram` connector remembers under its group's project, or
  its own.
- Names cannot be repeated. A file with no name or that is not JSON leaves that bot shown as broken; a wrong
  value is ignored.

## Asking for work

- **An errand** (`delegate`): something from another bot now. It answers only if the message asks it to.
- **A card** (`card`): work to follow on the board, because it has a date, waits for another, goes through
  several bots or the user asks for one. Its result comes back by itself to the chat that asked; one the
  user made stays on the board.
- **An automation**: something that repeats or starts by itself. It leaves its result in the inbox, or in the
  chat it writes to.

## Create, delete

- **A bot**: a new folder `bots/<id>`, with `<id>` in lowercase letters, digits and hyphens, not used before
  (also not in `trash`), holding `bot.json` and `SOUL.md`. The rest is generated.
- **A group**: a new folder `groups/<id>` with `group.json` (`{"name": "Company"}`) and, if it
  has rules, `AGENTS.md`.
- **Delete a bot**: tell the user to do it from the bot's menu in the app, which also stops its chats and
  deletes its automations. Never move its folder yourself. General (`general`) cannot be deleted.
- **Delete a group**: move its folder to `trash/` and take `group` out of its bots.

## Adding skills, plugins and MCP servers

Bots only get what is in `~/.config/opencode-bots`: nothing of what the user has for OpenCode. To add something, put it
there, or link to where it is; then it shows in bot mode's settings, or goes in `tools`. An MCP server can
also be added with `opencode mcp add <name> …` run in `~/.config/opencode-bots`. Engram needs both its MCP server and its
plugin there. Keys and sign-ins are the user's: never ask for a key or a password in the chat.
