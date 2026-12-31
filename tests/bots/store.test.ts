import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "bun:test"
import { syncBotConfig } from "../../server/isolation/config"
import { botAt, createBot, ensureGeneral, listBots, readBot, updateBot } from "../../server/bots/store"
import { temporaryFolder } from "../temporary"

const root = temporaryFolder()
const json = (id: string) => JSON.parse(readFileSync(join(root(), "bots", id, "bot.json"), "utf8"))
/** Stands for the `opencode.json` the plugin writes. */
const configure = (directory: string) => writeFileSync(join(directory, "opencode.json"), "{}")

test("General exists once and keeps what the user changed", () => {
  ensureGeneral(root(), configure)
  updateBot(root(), "general", { name: "Ayudante" })
  ensureGeneral(root(), configure)
  expect(listBots(root()).map((bot) => [bot.id, bot.name])).toEqual([["general", "Ayudante"]])
})

test("two bots cannot share a name, and renaming keeps the identifier", () => {
  const id = createBot(root(), { name: "Diseño web", description: "Pages" }, configure)
  expect(id).toBe("diseno-web")
  expect(() => createBot(root(), { name: "  DISEÑO WEB ", description: "" }, configure)).toThrow("name_taken")
  expect(() => createBot(root(), { name: "   ", description: "" }, configure)).toThrow("invalid")
  // Another name with the same spelling in the folder gets the next free one.
  expect(createBot(root(), { name: "Diseno web", description: "" }, configure)).toBe("diseno-web-2")

  updateBot(root(), id, { name: "Ventas", identity: "Be brief." })
  expect(json(id).name).toBe("Ventas")
  expect(readBot(root(), id).identity).toBe("Be brief.")
  expect(() => updateBot(root(), "diseno-web-2", { name: "ventas" })).toThrow("name_taken")
})

test("saving writes only what is sent, so what the bot wrote meanwhile stays", () => {
  const id = createBot(root(), { name: "Sales", description: "" }, configure)
  updateBot(root(), id, { model: { providerID: "p", id: "m" } })
  writeFileSync(join(root(), "bots", id, "MEMORY.md"), "noted by the bot")
  writeFileSync(join(root(), "bots", id, "bot.json"), JSON.stringify({ ...json(id), colour: "red" }))
  updateBot(root(), id, { description: "Sells", model: null })
  expect(json(id)).toEqual({ name: "Sales", description: "Sells", colour: "red" })
  expect(readBot(root(), id).memory).toBe("noted by the bot")
})

test("a wrong value in bot.json counts as not set, and the bot still works", () => {
  const id = createBot(root(), { name: "Sales", description: "" }, configure)
  writeFileSync(join(root(), "bots", id, "bot.json"), '{"name":"Sales","group":3,"model":7}')
  expect(readBot(root(), id).file).toEqual({ name: "Sales", description: "" })
})

test("a bot with an unreadable bot.json is listed as broken and never rewritten", () => {
  ensureGeneral(root(), configure)
  mkdirSync(join(root(), "bots", "wrong"))
  writeFileSync(join(root(), "bots", "wrong", "bot.json"), "{ not json")
  mkdirSync(join(root(), "bots", "nameless"))
  writeFileSync(join(root(), "bots", "nameless", "bot.json"), '{"description":""}')

  expect(listBots(root()).map((bot) => [bot.id, "broken" in bot])).toEqual([
    ["general", false],
    ["nameless", true],
    ["wrong", true],
  ])
  expect(() => updateBot(root(), "wrong", { name: "Fixed" })).toThrow("broken")
  createBot(root(), { name: "Still works", description: "" }, configure)
})

test("only folders under bots belong to a bot, and identifiers cannot leave them", () => {
  expect(botAt("/r", "/r/bots/sales")).toBe("sales")
  expect(botAt("/r", "/r/bots/sales/notes")).toBe("sales")
  expect(botAt("/r", "/r/bots")).toBe(undefined)
  expect(botAt("/r", "/other/bots/sales")).toBe(undefined)
  expect(() => readBot(root(), "../elsewhere")).toThrow("missing")
})

test("an unreadable General is listed as broken beside the others", () => {
  mkdirSync(join(root(), "bots", "general", "bot.json"), { recursive: true })
  createBot(root(), { name: "Sales", description: "" }, configure)
  expect(() => ensureGeneral(root(), configure)).toThrow()
  configure(join(root(), "bots", "general"))
  expect(listBots(root()).map((bot) => [bot.id, "broken" in bot])).toEqual([
    ["general", true],
    ["sales", false],
  ])
})

test("a new bot does not take the identifier of one that existed", () => {
  expect(createBot(root(), { name: "Sales", description: "" }, configure, ["sales"])).toBe("sales-2")
})

test("recognizes a bot folder through a link", () => {
  createBot(root(), { name: "Sales", description: "" }, configure)
  const link = join(root(), "link")
  symlinkSync(join(root(), "bots", "sales"), link)
  expect(botAt(root(), link)).toBe("sales")
})

test("a bot without its isolation is not listed as healthy", () => {
  const fail = () => {
    throw new Error("disk full")
  }
  expect(() => createBot(root(), { name: "Sales", description: "" }, fail)).toThrow("disk full")
  expect(listBots(root())).toEqual([{ id: "sales", directory: join(root(), "bots", "sales"), name: "sales", description: "", broken: true }])
})

test("writing over a linked file replaces the link and leaves what it pointed at", () => {
  const theirs = join(root(), "global.json")
  writeFileSync(theirs, "theirs")
  const id = createBot(root(), { name: "Sales", description: "" }, configure)
  rmSync(join(root(), "bots", id, "opencode.json"))
  symlinkSync(theirs, join(root(), "bots", id, "opencode.json"))
  syncBotConfig(join(root(), "bots", id), {}, { folder: "/p", name: "p" })
  expect(readFileSync(theirs, "utf8")).toBe("theirs")
  expect(readFileSync(join(root(), "bots", id, "opencode.json"), "utf8")).toContain("policies")
})

test("keeps the allowed plugin names until OpenCode says how the plugin was installed", () => {
  const allowed = () =>
    JSON.parse(readFileSync(join(root(), "opencode.json"), "utf8"))
      .policies.filter((policy: { effect: string }) => policy.effect === "allow")
      .map((policy: { resource: string }) => policy.resource)
  syncBotConfig(root(), {}, { folder: "/cache/p", name: "p", installed: "github:someone/p" })
  syncBotConfig(root(), {}, { folder: "/cache/p", name: "p" })
  expect(allowed()).toContain("github:someone/p")
  syncBotConfig(root(), {}, { folder: "/moved/p", name: "p", installed: "/moved/p" })
  expect(allowed()).toEqual(["/moved/p", "p"])
})
