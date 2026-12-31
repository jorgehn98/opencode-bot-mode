import { expect, test } from "bun:test"
import { botConfig } from "../../server/isolation/config"

test("no bot has the tools that reach other sessions", () => {
  const { plugins } = JSON.parse(botConfig({}, ["bot-mode"]))
  expect(plugins).toContain("-opencode.tool.cross-session")
  // `move` lives with OpenCode's own session tools.
  expect(plugins).toContain("-opencode.tools")
  // A bot schedules its own work when asked to.
  expect(plugins).not.toContain("-opencode.tool.automation")
})

test("a bot's rules of its own: not OpenCode's API, and its working folder is never asked about", () => {
  const api = { effect: "deny", action: "opencode_api", resource: "*" }
  expect(JSON.parse(botConfig({}, [])).permissions).toEqual([api])
  expect(JSON.parse(botConfig({ workdir: "/work/site" }, [])).permissions).toEqual([
    api,
    { effect: "allow", action: "external_directory", resource: "/work/site/*" },
  ])
})
