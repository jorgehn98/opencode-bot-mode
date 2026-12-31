# opencode-bot-mode

OpenCode Desktop plugin that adds a Bots mode. TypeScript, one package: a server part (`server/`), an interface part (`gui/`) and what one can ask of the other (`contract/`).

## Read before changing something

The documentation is in Spanish.

| Area | Read |
|---|---|
| What it must do | [docs/decisions/product.md](docs/decisions/product.md), which wins over everything else |
| How it is built, what is proven, accepted limits | [docs/architecture/overview.md](docs/architecture/overview.md) |
| Any screen | [docs/references/opencode-style.md](docs/references/opencode-style.md) |
| Running it from a clone, and the tests | [docs/guides/install.md](docs/guides/install.md) |
| What it was tested with | [docs/references/tested-setup.md](docs/references/tested-setup.md) |
| A new OpenCode version | [docs/references/opencode-updates.md](docs/references/opencode-updates.md). Update it whenever the plugin starts relying on something else inside OpenCode |

## Rules

- **Simple, and working perfectly.** When in doubt, leave it out. If OpenCode already does it, use OpenCode's.
- **Normal mode stays as it is without the plugin.** Bots belong only to Bots mode, which looks and behaves like Normal.
- **Nothing personal in git:** no names, emails, companies, user paths or real examples. Examples use generic names. `private/`, `work/` and `worktrees/` are local and ignored: never force them in.
- **Organized by domain** (`bots`, `groups`, `sessions`, `library`, `memory`, `delegation`, `automations`, `kanban`, `inbox`…), the same names in `server/`, `gui/` and `tests/`. No `utils` or `helpers` folders.
- **React to OpenCode's events instead of polling.** The exceptions are in the code, each with its reason.
- **Validate before adding** anything to OpenCode: a format error turns the plugin off in that folder.
- Measurements that depend on OpenCode's layout live only in `gui/native.ts`, and the HTTP routes of automations only in `gui/automations/api.ts`.
- Interface texts go by key, in `gui/locales/`, one file per OpenCode language. A new text goes in all of them. For words OpenCode already has, use its key.
- Code, README and this file in English; `docs/` in Spanish.
- `@opencode/plugin` is the only runtime dependency. Adding another needs the maintainer's approval.
- Never touch the user's own OpenCode settings or data. Tests run in an isolated environment.

## Checks

| Command | When |
|---|---|
| `pnpm typecheck` and `pnpm test` | Every change |
| `pnpm test:app uso`, and again with `--dark` | Anything on screen. Look at the screenshots too |
| `pnpm test:app herramientas` | What bots receive and can do: extensions, permissions, errands, cards, automations, Engram |
| `pnpm test:app aislamiento` | What reaches a bot from the user's OpenCode |

Run the app walkthroughs one at a time: two at once can hang the graphics.

## Work

- `main` always works. Each change goes in its own branch and worktree under `worktrees/`, with its PR in draft until the checks and an independent review pass.
- Merging, making the repository public and publishing to npm need the maintainer's order at that moment.
