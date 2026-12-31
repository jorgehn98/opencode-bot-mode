import { expect, test } from "bun:test"
import { adjustCall } from "../../server/memory/engram"

const bot = { connector: "engram", project: "company-a", name: "Marketing" }
const adjust = (tool: string, input: Record<string, unknown>) => adjustCall(`engram_${tool}`, input, bot)

test("signs what a bot saves and puts it in the bot's project", () => {
  expect(adjust("mem_save", { title: "t", content: "Fact.\n", project: "other" })).toEqual({
    title: "t",
    content: "Fact.\n\nBot: Marketing",
    project: "company-a",
  })
  expect(adjust("mem_session_summary", { content: "Done" })).toEqual({ content: "Done\n\nBot: Marketing", project: "company-a" })
  expect(adjust("mem_update", { id: 1, content: "New" }).content).toBe("New\n\nBot: Marketing")
  // Engram takes a memory's text under this name too.
  expect(adjust("mem_save", { title: "t", observation: "Fact." }).observation).toBe("Fact.\n\nBot: Marketing")
})

test("files what the user said as it was said", () => {
  expect(adjust("mem_save_prompt", { content: "Do it" })).toEqual({ content: "Do it", project: "company-a" })
})

test("does not sign twice, and leaves an update that changes no text", () => {
  expect(adjust("mem_save", { title: "t", content: "Fact.\n\nBot: Marketing" }).content).toBe("Fact.\n\nBot: Marketing")
  expect(adjust("mem_update", { id: 1, find: "a", replace: "b" })).toEqual({ id: 1, find: "a", replace: "b", expected_project: "company-a" })
})

test("changes and deletes only what is in its own project", () => {
  for (const tool of ["mem_update", "mem_delete", "mem_consolidate"])
    expect(adjust(tool, { id: 1, expected_project: "other" }).expected_project).toBe("company-a")
})

test("searches its own project unless asked for another or for all", () => {
  expect(adjust("mem_search", { query: "q" })).toEqual({ query: "q", project: "company-a" })
  expect(adjust("mem_search", { query: "q", project: "other" })).toEqual({ query: "q", project: "other" })
  expect(adjust("mem_search", { query: "q", all_projects: true })).toEqual({ query: "q", all_projects: true })
  expect(adjust("mem_context", {})).toEqual({ project: "company-a" })
  expect(adjust("mem_timeline", { observation_id: 1 })).toEqual({ observation_id: 1, project: "company-a" })
})

test("leaves every other tool alone", () => {
  const input = { content: "x" }
  expect(adjustCall("other_mem_save", input, bot)).toBe(input)
  expect(adjustCall("write", input, bot)).toBe(input)
})
