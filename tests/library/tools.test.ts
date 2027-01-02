import { mkdirSync, rmSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { expect, test } from "bun:test"
import { createBot, readBot, updateBot } from "../../server/bots/store"
import { saveGroup } from "../../server/groups/store"
import { botConfig } from "../../server/isolation/config"
import { assign, toolsOf } from "../../server/library/tools"
import { temporaryFolder } from "../temporary"

const root = temporaryFolder()
const configure = (directory: string) => writeFileSync(join(directory, "opencode.json"), "{}")

function skill(name: string) {
  const directory = join(root(), "skills", name)
  mkdirSync(directory, { recursive: true })
  writeFileSync(join(directory, "SKILL.md"), "Body.\n")
  return directory
}

function plugin(name: string) {
  const directory = join(root(), "plugins", name)
  mkdirSync(directory, { recursive: true })
  return directory
}
/** `~/.config/opencode-bots/opencode.json` with these MCP servers. */
function connectors(...names: string[]) {
  const servers = Object.fromEntries(names.map((name) => [name, { type: "local", command: [name] }]))
  writeFileSync(join(root(), "opencode.json"), JSON.stringify({ mcp: { servers } }))
}

/** Two bots in a group and one outside it. */
function team() {
  const group = saveGroup(root(), { name: "Web", rules: "" })
  const member = (name: string) => {
    const id = createBot(root(), { name, description: "" }, configure)
    updateBot(root(), id, { group })
    return id
  }
  const design = member("Design")
  const code = member("Code")
  const sales = createBot(root(), { name: "Sales", description: "" }, configure)
  return { group, design, code, sales }
}
const tools = (bot: string) => toolsOf(root(), readBot(root(), bot))
const receives = (bot: string) => {
  const { skills, connectors, plugins } = tools(bot)
  return [...skills.map((s) => s.id), ...connectors, ...plugins.map((path) => basename(path))].sort()
}

test("what is assigned reaches exactly the bots of that level", () => {
  const { group, design, code, sales } = team()
  assign(root(), "skills", skill("common"), { add: { common: true } })
  assign(root(), "skills", skill("web"), { add: { groups: [group] } })
  connectors("mail")
  assign(root(), "plugins", plugin("notes"), { add: { groups: [group] } })
  assign(root(), "connectors", "mail", { add: { bots: [sales] } })
  expect(receives(design)).toEqual(["common", "notes", "web"])
  expect(receives(code)).toEqual(["common", "notes", "web"])
  expect(receives(sales)).toEqual(["common", "mail"])
})

test("a skill whose folder is gone is not allowed by its name, so no other of that name gets in", () => {
  const { design } = team()
  const path = skill("review")
  assign(root(), "skills", path, { add: { bots: [design] } })
  rmSync(path, { recursive: true })
  expect(tools(design).skills).toEqual([])
  expect(botConfig({ skills: tools(design).skills }, [])).not.toContain('"review"')
})

test("a name a policy would read as a pattern reaches nobody", () => {
  const { design } = team()
  connectors("*", "en?")
  for (const name of ["*", "en?"]) assign(root(), "connectors", name, { add: { bots: [design] } })
  expect(receives(design)).toEqual([])
})

test("turning a thing off for a bot takes out what it inherits, one after another, and on gives it back", () => {
  const { group, design, code } = team()
  assign(root(), "skills", skill("common"), { add: { common: true } })
  assign(root(), "skills", skill("web"), { add: { groups: [group] } })
  assign(root(), "skills", skill("common"), { remove: { bots: [design] } })
  assign(root(), "skills", skill("web"), { remove: { bots: [design] } })
  expect(receives(design)).toEqual([])
  expect(receives(code)).toEqual(["common", "web"])
  assign(root(), "skills", skill("common"), { add: { bots: [design] } })
  expect(receives(design)).toEqual(["common"])
})

test("what a bot's file says after taking out and giving back, its own and what it inherits", () => {
  const { sales } = team()
  const saved = () => {
    const { tools, without } = readBot(root(), sales).file!
    return { tools, without }
  }
  const [a, b] = [skill("a"), skill("b")]
  assign(root(), "skills", a, { add: { bots: [sales] } })
  expect(saved()).toEqual({ tools: { skills: [a] }, without: undefined })
  // Shared by all later: taken out, its own stays for when it is no longer shared.
  assign(root(), "skills", a, { add: { common: true } })
  assign(root(), "skills", a, { remove: { bots: [sales] } })
  expect(saved()).toEqual({ tools: { skills: [a] }, without: { skills: [a] } })
  expect(receives(sales)).toEqual([])
  assign(root(), "skills", a, { remove: { common: true } })
  expect(receives(sales)).toEqual(["a"])
  // Its own is only taken off, and the mark goes with it.
  assign(root(), "skills", a, { remove: { bots: [sales] } })
  expect(saved()).toEqual({ tools: undefined, without: undefined })
  // Giving back what it inherits adds nothing of its own.
  assign(root(), "skills", b, { add: { common: true }, remove: { bots: [sales] } })
  expect(saved()).toEqual({ tools: undefined, without: { skills: [b] } })
  assign(root(), "skills", b, { add: { bots: [sales] } })
  expect(saved()).toEqual({ tools: undefined, without: undefined })
  expect(receives(sales)).toEqual(["b"])
})
