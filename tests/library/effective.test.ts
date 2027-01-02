import { expect, test } from "bun:test"
import { received } from "../../gui/library/effective"
import type { ToolLevels } from "../../contract/types"

const skills = (levels: ToolLevels) =>
  received(levels).skills.map(({ id, from, removed }) => `${id}:${from}${removed ? ":removed" : ""}`)

test("a bot receives what the three levels assign, and nothing else", () => {
  expect(skills({})).toEqual([])
  expect(skills({ common: { skills: ["a"] }, group: { skills: ["b"] }, own: { skills: ["c"] } })).toEqual([
    "a:common",
    "b:group",
    "c:bot",
  ])
})

test("each thing is received once, from the widest level that assigns it", () => {
  expect(skills({ common: { skills: ["a", "b"] }, group: { skills: ["a", "c"] }, own: { skills: ["b", "c"] } })).toEqual([
    "a:common",
    "b:common",
    "c:group",
  ])
})

test("a bot takes out what it inherits, and only that", () => {
  const levels = { common: { skills: ["a"] }, group: { skills: ["b"] }, own: { skills: ["c"] } }
  expect(skills({ ...levels, without: { skills: ["a", "b", "c", "never"] } })).toEqual([
    "a:common:removed",
    "b:group:removed",
    "c:bot",
  ])
})

test("kinds do not mix, and a removal of one kind leaves the others", () => {
  const all = received({ common: { skills: ["x"], connectors: ["x"] }, without: { skills: ["x"] } })
  expect(all.skills).toEqual([{ id: "x", from: "common", removed: true }])
  expect(all.connectors).toEqual([{ id: "x", from: "common" }])
  expect(all.plugins).toEqual([])
})
