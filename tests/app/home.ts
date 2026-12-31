// The sandbox's user: a fake provider, this plugin, and global things a bot must never receive.
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

export function put(path: string, content: string | object) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof content === "string" ? content : JSON.stringify(content, null, 2))
}

/** Text that reaches the model only through the user's normal configuration. */
export const DECOYS = {
  globalRules: "DECOY_GLOBAL_AGENTS",
  parentRules: "DECOY_PARENT_AGENTS",
  instructions: "DECOY_INSTRUCTIONS",
  skill: "DECOY_SKILL",
  connector: "DECOY_CONNECTOR",
  plugin: "DECOY_PLUGIN",
  buildSystem: "DECOY_BUILD_SYSTEM",
  subagent: "DECOY_SUBAGENT",
  reference: "DECOY_REFERENCE",
  // Experimental, switched on below: the user's personal memory folder.
  personalMemory: "Your personal workspace",
}

/** Of the user's configuration, what a bot shares: its agents. */
export const AGENTS = [DECOYS.buildSystem, DECOYS.subagent]

export function prepareHome(plugin = "/plugin", connectors: Record<string, object> = {}) {
  const config = "/h/.config/opencode"
  put(`${config}/opencode.json`, {
    model: "falso/base",
    providers: {
      falso: {
        name: "Falso",
        package: "@opencode/ai/providers/openai-compatible",
        settings: { baseURL: "http://127.0.0.1:9911/v1", apiKey: "x" },
        models: { base: { limit: { context: 100000, output: 1000 } }, otro: { variants: [{ id: "low", body: { reasoning_effort: "low" } }, { id: "high", body: { reasoning_effort: "high" } }] }, titulos: {}, resumenes: {} },
      },
    },
    // Keep the built-in online provider out of the model lists: the sandbox has no network.
    policies: [{ effect: "deny", action: "provider.use", resource: "opencode" }],
    plugins: [plugin, "/h/decoy-plugin"],
    instructions: ["/h/decoys/extra.md"],
    agents: {
      build: { system: DECOYS.buildSystem },
      // The models a bot uses for this work.
      title: { model: "falso/titulos" },
      compaction: { model: "falso/resumenes" },
      "decoy-primary": { mode: "primary", description: "Mine", system: "DECOY_PRIMARY_SYSTEM" },
      "decoy-subagent": { mode: "subagent", description: DECOYS.subagent },
    },
    // A rule a bot inherits: no web search.
    permissions: [{ action: "websearch", resource: "*", effect: "deny" }],
    commands: { "decoy-command": { template: "Nothing.", description: "DECOY_COMMAND" } },
    experimental: { home_memory: true },
    references: { "decoy-reference": { path: "/h/decoys", description: DECOYS.reference } },
    mcp: {
      servers: {
        decoy: { type: "local", command: ["bun", "/plugin/tests/app/fixtures/mcp.ts"], codemode: false },
        ...connectors,
      },
    },
  })
  put(`${config}/AGENTS.md`, `${DECOYS.globalRules}\n`)
  put("/h/AGENTS.md", `${DECOYS.parentRules}\n`)
  put("/h/decoys/extra.md", `${DECOYS.instructions}\n`)
  put(`${config}/skills/decoy/SKILL.md`, `---\nname: decoy\ndescription: ${DECOYS.skill}\n---\nNothing.\n`)
  put("/h/decoy-plugin/package.json", { name: "decoy-plugin", type: "module", exports: { ".": "./index.ts" } })
  put("/h/decoy-plugin/index.ts", 'export { default } from "/plugin/tests/app/fixtures/plugin.ts"\n')
}
