# opencode-bot-mode

Persistent bots for [OpenCode](https://opencode.ai) Desktop. Each bot has its own identity, model, memory, tools and sessions, and bots can hand work to each other.

The plugin adds a **Bots** mode next to the OpenCode you already know, which becomes **Normal** mode. An icon in the sidebar switches between them. Bots mode is drawn with OpenCode's own components, so Home, the sidebar and the chats work the way you are used to, with bots where projects would be.

This is a community plugin. It is not made or endorsed by the OpenCode team.

![A chat with a bot that asked another one to check two figures](docs/images/chat.png)

![The Kanban board, with the cards of three bots](docs/images/kanban.png)

## What you get

- **Bots.** Each one has a name, a description, an identity (`SOUL.md`), a model, a working folder and an icon. A bot called General comes with the plugin and knows how to set up the others: you can ask it for a new bot, a skill or an MCP server in plain words.
- **Groups.** Optional. The bots of a group share rules, extensions and their memory in Engram.
- **Separate extensions.** Bots only use the skills, plugins and MCP servers you add for them, and you choose whether each one is for every bot, a group or a single bot. Yours stay in Normal mode. The one exception is a bot's working folder: its skills come with it.
- **Errands.** A bot can ask another for something and get the answer back in the same chat.
- **Kanban.** Cards for work you want to follow. A card can have a date, wait for another card or pass from one bot to another. When a bot cannot go on without you, its card moves to "Needs you" and continues once you comment.
- **Automations.** OpenCode's own, for a bot: a prompt or a script, once or on a schedule.
- **Inbox.** The sessions that cards and automations opened while you were doing something else.
- **Memory.** Each bot always has its own `MEMORY.md` in front of it, also in a group. It can also be reviewed once a day from the bot's conversations, which is off by default and sends the file and those conversations to the review model you choose, or else to the bot's own. For long-term memory, bots can use [Engram](https://github.com/Gentleman-Programming/engram).

The interface follows OpenCode's language, in all the languages OpenCode has. All but Spanish and English are machine translated, and corrections are welcome.

## Requirements

| | |
|---|---|
| **OpenCode Desktop** | 2.7.0 or later. The plugin relies on an experimental interface API, so a new OpenCode version can break something until the plugin is updated |
| **System** | Tested on Linux. macOS and Windows have not been tested |
| **Layout** | Sidebar, in Settings > Preferences > Layout. With tabs, the mode icon and the list of bots do not show |
| **A model** | Any provider you have connected in OpenCode |

## Install

1. Add the plugin to `plugins` in `~/.config/opencode/opencode.json`, next to what you already have there:

   ```json
   { "plugins": ["opencode-bot-mode"] }
   ```

2. Open OpenCode Desktop and choose **Enable** when it asks about the plugin "Bots".
3. In Settings > Preferences, set Layout to **Sidebar**.
4. Press the mode icon at the top of the sidebar.

OpenCode asks for two permissions: `server-rpc`, to talk to the plugin's server part, and `server-write`, to rename, archive, delete and mark sessions, and to change the bots' projects and automations. It asks again whenever an update changes the interface.

## Update

There are two ways to get new versions:

**By hand**, if you installed it as above. In OpenCode, go to **Settings > Extensions > Plugins** and press **Check for updates**. If there is a new version, press **Update** next to the plugin. In a terminal, `opencode plugin update opencode-bot-mode` does the same.

**Automatically.** Add `@latest` to the name in `~/.config/opencode/opencode.json`, and OpenCode installs new versions by itself. It looks for them when it starts and once a day:

```json
{ "plugins": ["opencode-bot-mode@latest"] }
```

What changes in each version is in the [changelog](CHANGELOG.md).

## First steps

1. In Home, press **+** next to the list of bots, and give the new bot a name and a description. The other bots read the description to know whom to turn to.
2. Its settings open: write who it is in **Identity** and choose its model. Later they are in the bot's menu, under **Bot settings**.
3. Start a session with it, or create a card for it in **Kanban**.

You can also ask General: "Create a bot that reviews my texts, and give it a skill with my style rules".

## Adding skills, plugins and MCP servers

Put them in `~/.config/opencode-bots/`:

| What | Where |
|---|---|
| Skills | `skills/<name>/SKILL.md` |
| Plugins | `plugins/`, as a `.ts` or `.js` file or a folder |
| Plugins from npm or Git | `plugins` in `opencode.json` |
| MCP servers | `mcp.servers` in `opencode.json`, in OpenCode's format |

For example, in `opencode.json`:

```json
{ "plugins": ["a-plugin-from-npm", "git+https://github.com/someone/a-plugin.git"] }
```

A bot also has the skills of its working folder (`.opencode/skills`, `.agents/skills`, `.claude/skills`) and reads its `AGENTS.md`, always on.

Then choose who gets each one in Settings > Bots: under **Extensions** of a bot, of a group or of all bots. To share something with your own OpenCode without keeping two copies, link to it from there.

An MCP server that asks you to sign in uses the same account in both modes if it has the same name and address in both. Give it another name to keep the accounts apart.

### Long-term memory with Engram

Bots need Engram's MCP server, named `engram`, and its OpenCode plugin:

```sh
cd ~/.config/opencode-bots &&
opencode mcp add engram -- engram mcp &&
ln -s "/path/to/engram.ts" plugins/
```

Assign both to the bots that should remember. A bot saves under its group, or under its own name if it has none.

## Good to know

- **Bots keep working with the window closed.** OpenCode has "Keep running in the background" on by default, in Settings > Preferences. Nothing runs while the computer is off or asleep; cards that were due start when OpenCode is back.
- **Nobody is asked while you are away.** In sessions opened by cards and automations, anything that would need your permission is denied, and the bot is told why. What you already allow in OpenCode stays allowed.
- **Bots can do what an OpenCode session can.** They read and change files and run commands, without asking inside their working folder. Keeping their extensions apart is a way to stay organized, not a security barrier between bots.
- **Bots show in a few places of Normal mode**, such as the project list and Automations, because OpenCode does not let a plugin hide them.
- **If `~/.config` is a Git repository**, the plugin runs `git init` in each bot's folder, so your repository leaves those folders out. The rest of `~/.config/opencode-bots`, including the keys of your MCP servers in its `opencode.json`, stays in your repository: add `opencode-bots/` to its `.gitignore`, and check that nothing of it is tracked already.

## Your data

The plugin has no servers and sends nothing anywhere by itself. Conversations go to the model provider you choose, as in any OpenCode session.

| What | Where |
|---|---|
| Bots, groups, skills, plugins and MCP servers | `~/.config/opencode-bots/` |
| Cards | `~/.local/share/opencode-bots/` |
| Conversations and automations | OpenCode |

As OpenCode's, the two folders follow `XDG_CONFIG_HOME` and `XDG_DATA_HOME` if you set them. Deleted bots go to `~/.config/opencode-bots/trash/`.

## Uninstall

1. In Bots mode, delete the automations and the cards that have a date. Otherwise they would still fire.
2. Remove `opencode-bot-mode` from `plugins` in `~/.config/opencode/opencode.json`.
3. Delete the two folders above if you do not want to keep your bots.

The bots' sessions stay in OpenCode and show in Normal mode, and the bots stay in its list of projects. If you delete their folders, OpenCode asks for another directory before going on in one of those sessions.

## Development

The code is in English and the documentation in Spanish.

- [How bot mode works](docs/decisions/product.md)
- [Architecture and accepted limits](docs/architecture/overview.md)
- [Installing from a clone and running the tests](docs/guides/install.md)
- [Tested setup](docs/references/tested-setup.md)
- [What to check in each OpenCode version](docs/references/opencode-updates.md)

## License

[MIT](LICENSE). Two icons come from OpenCode, under [its MIT license](gui/icons/LICENSE-opencode).
