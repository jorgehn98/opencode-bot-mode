import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "bun:test"
import { createBot, leaveGroup, listBots, updateBot } from "../../server/bots/store"
import { listGroups, readGroup, removeGroup, saveGroup } from "../../server/groups/store"
import { temporaryFolder } from "../temporary"

const root = temporaryFolder()
const configure = (directory: string) => writeFileSync(join(directory, "opencode.json"), "{}")

test("a group keeps its identifier and unknown fields when renamed, and names are not shared", () => {
  const id = saveGroup(root(), { name: "Web team", rules: "Be kind." })
  expect(id).toBe("web-team")
  const path = join(root(), "groups", id, "group.json")
  writeFileSync(path, JSON.stringify({ version: 1, name: "Web team", colour: "red" }))
  expect(() => saveGroup(root(), { name: " web TEAM ", rules: "" })).toThrow("name_taken")
  saveGroup(root(), { id, name: "Sites", rules: "" })
  expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ version: 1, name: "Sites", colour: "red" })
  expect(listGroups(root())).toEqual([{ id, name: "Sites" }])
})

test("a group that cannot be read counts as none", () => {
  const id = saveGroup(root(), { name: "Web", rules: "" })
  writeFileSync(join(root(), "groups", id, "group.json"), "{ not json")
  expect(readGroup(root(), id)).toBeUndefined()
  expect(listGroups(root())).toEqual([])
  expect(readGroup(root(), "../bots")).toBeUndefined()
})

test("deleting a group leaves its bots without one", () => {
  const group = saveGroup(root(), { name: "Web", rules: "" })
  updateBot(root(), createBot(root(), { name: "Design", description: "" }, configure), { group })
  leaveGroup(root(), group)
  removeGroup(root(), group)
  expect(existsSync(join(root(), "groups", group))).toBe(false)
  expect(listBots(root())[0]).not.toHaveProperty("group")
})
