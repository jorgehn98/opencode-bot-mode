import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "bun:test"
import { syncBotConfig } from "../../server/isolation/config"
import { ownConnectors, ownPlugins, pluginLoading, prepareOwn } from "../../server/library/own"
import { temporaryFolder } from "../temporary"

const root = temporaryFolder()
const file = (path: string, text: string) => {
  mkdirSync(join(root(), path, ".."), { recursive: true })
  writeFileSync(join(root(), path), text)
}
const local = { type: "local", command: ["run"] }

test("MCP servers are those ~/.config/opencode-bots names, comments and all", () => {
  expect(ownConnectors(root())).toEqual([])
  const servers = JSON.stringify({ good: local, far: { type: "remote", url: "https://x.test/a//b" }, bad: "run" })
  file("opencode.json", `{\n  // Mine\n  "mcp": { "servers": ${servers} }, /* that */\n}\n`)
  expect(ownConnectors(root())).toEqual(["far", "good"])
  file("opencode.json", "{ not json")
  expect(ownConnectors(root())).toEqual([])
  rmSync(join(root(), "opencode.json"))
  expect(ownConnectors(root())).toEqual([])
})

test("each plugin is loaded one way: found by OpenCode through the link or the settings, never also named", () => {
  prepareOwn(root())
  file("plugins/one.ts", "")
  file("plugins/folder/package.json", "{}")
  file("plugins/notes.md", "")
  const declared = ["some-package", { package: "@scope/other@^2" }, "git+https://x.test/a.git#v1", "./elsewhere", "-gone"]
  file("opencode.json", JSON.stringify({ plugins: declared }))
  const at = (name: string) => join(root(), "plugins", name)
  const git = "git+https://x.test/a.git#v1"
  expect(ownPlugins(root())).toEqual([at("folder"), at("one.ts"), "@scope/other@^2", git, "some-package"].sort())
  const linked = (name: string) => join(root(), ".opencode", "plugins", name)
  // A single file cannot be named to OpenCode: it is found through the link.
  expect(pluginLoading(root(), [at("folder"), at("one.ts"), "@scope/other@^2", git])).toEqual({
    listed: [],
    found: [linked("folder"), linked("one.ts"), "@scope/other", git],
  })
})

test("what the user already has at the link stays, and folders are then named", () => {
  file(".opencode/plugins/theirs.ts", "")
  file("plugins/folder/package.json", "{}")
  prepareOwn(root())
  const folder = join(root(), "plugins", "folder")
  expect(ownPlugins(root())).toEqual([folder])
  expect(pluginLoading(root(), [folder])).toEqual({ listed: [folder], found: [] })
})

test("a plugin a bot no longer gets is not kept as this plugin's own path", () => {
  const directory = join(root(), "bot")
  const self = { folder: "/plugin", name: "opencode-bot-mode" }
  syncBotConfig(directory, { found: ["some-package"] }, self)
  syncBotConfig(directory, {}, self)
  const policies = JSON.parse(readFileSync(join(directory, "opencode.json"), "utf8")).policies
  expect(policies.map((policy: any) => policy.resource)).not.toContain("some-package")
})
