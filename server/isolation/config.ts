// The `opencode.json` of a bot folder, which isolates it on its own: it works with the plugin turned
// off. OpenCode's parts that load what the user configured are switched off, skills among them, and policies
// keep connectors and plugins out. Generated: it is rewritten whenever it differs.
import { join } from "node:path"
import type { ModelChoice } from "../../contract/types"
import { read, realPath, write } from "../storage/files"
import { ownRepository } from "./repository"

const SWITCHED_OFF = [
  "opencode.config.instruction", // global and parent AGENTS.md, and the `instructions` setting
  "opencode.config.reference",
  "opencode.config.command",
  // Skills on disk: the user's, the bots' own folder and `.claude` and `.agents`. A bot's are added by the
  // plugin, so what is left are those of its plugins and of its MCP servers.
  "opencode.config.skill",
  "opencode.config.compatibility",
  "opencode.skill", // OpenCode's own
  "opencode.home-memory", // experimental: the user's personal memory folder, offered as a reference
  // A session opened elsewhere would have the user's own tools and none of the bot's limits, and these
  // ask no permission. Bots reach each other with tools of their own.
  "opencode.tool.cross-session", // create and prompt another session
  "opencode.tools", // move a session to another folder; also renaming, worktrees and the model list
]

const GIVEN = "opencode-bot-mode:given"

export interface BotChoices {
  model?: ModelChoice
  /** Percentage of the context at which chats are compacted. */
  compaction?: number
  /** The skills it receives: their names and the folders they live in. */
  skills?: Array<{ id: string; path: string }>
  /** The names of the connectors it receives. */
  connectors?: string[]
  /** The plugins it receives and has to name: folders or package names. */
  plugins?: string[]
  /** Those OpenCode finds by itself, which it only has to allow. */
  found?: string[]
  /** Its working folder, apart from its own. */
  workdir?: string
}

/** `plugins` names this plugin as OpenCode's policies see it: its folder, or its package name. */
export function botConfig(choices: BotChoices, self: readonly string[]) {
  const { model, compaction, skills = [], connectors = [], plugins = [], found = [], workdir } = choices
  const allow = (action: string, resources: readonly string[]) =>
    resources.map((resource) => ({ effect: "allow", action, resource }))
  return (
    JSON.stringify(
      {
        ...(model ? { model: `${model.providerID}/${model.id}${model.variant ? `#${model.variant}` : ""}` } : {}),
        plugins: [...SWITCHED_OFF.map((id) => `-${id}`), ...plugins],
        // OpenCode does not read them here: they are named so that the file changes with them, which tells the plugin.
        ...(skills.length ? { skills: skills.map((skill) => skill.path) } : {}),
        // OpenCode keeps this much of the context free, so compacting at 60% leaves a 40% buffer.
        ...(compaction ? { compaction: { buffer: `${100 - compaction}%` } } : {}),
        permissions: [
          // Code Mode's `fetch` of `opencode:///api/...` reaches any session without the tools switched off above.
          { effect: "deny", action: "opencode_api", resource: "*" },
          // Its working folder is its own: working there is never asked about.
          ...(workdir ? [{ effect: "allow", action: "external_directory", resource: `${workdir}/*` }] : []),
        ],
        // The last matching statement wins: deny everything, then allow what the bot receives.
        policies: [
          // OpenCode's own that come with tools the bot keeps.
          { effect: "deny", action: "skill.use", resource: "browser" },
          { effect: "deny", action: "skill.use", resource: "codemode-agents" },
          { effect: "deny", action: "mcp.use", resource: "*" },
          // A connector is defined, keys included, in the `opencode.json` of the bots' folder, which this file does not repeat.
          ...allow("mcp.use", connectors),
          { effect: "deny", action: "plugin.use", resource: "*" },
          ...allow("plugin.use", self),
          // Says nothing: it marks where this plugin's own paths end.
          { effect: "deny", action: "plugin.use", resource: GIVEN },
          ...allow("plugin.use", [...plugins, ...found]),
        ],
      },
      null,
      2,
    ) + "\n"
  )
}

/** The paths this plugin was allowed by, leaving out the plugins the bot was given. */
function allowedBefore(text: string | undefined): string[] {
  try {
    const previous = JSON.parse(text!)
    const policies = previous.policies as Array<{ effect: string; action: string; resource: string }>
    const given = policies.findIndex((policy) => policy.resource === GIVEN)
    return (given < 0 ? policies : policies.slice(0, given))
      .filter((policy) => policy.effect === "allow" && policy.action === "plugin.use")
      .map((policy) => policy.resource)
      .filter((resource) => !previous.plugins?.includes(resource))
  } catch {
    return []
  }
}

export function syncBotConfig(
  directory: string,
  choices: BotChoices,
  plugin: { folder: string; name: string; installed?: string },
) {
  const path = join(directory, "opencode.json")
  const previous = read(path)
  // While OpenCode has not listed the plugin yet, how it was installed is unknown (a Git address, say):
  // what was allowed stays. Afterwards, only other paths to this same folder do.
  const kept = allowedBefore(previous).filter((name) => !plugin.installed || realPath(name) === plugin.folder)
  const names = [plugin.folder, plugin.name, ...(plugin.installed ? [plugin.installed] : []), ...kept]
  write(path, botConfig(choices, [...new Set(names)]))
  ownRepository(directory)
}
