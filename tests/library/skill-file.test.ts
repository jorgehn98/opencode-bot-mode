import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "bun:test"
import { readSkill } from "../../server/library/skill-file"
import { temporaryFolder } from "../temporary"

const root = temporaryFolder()
const skill = (text: string) => {
  const folder = join(root(), "notes")
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "SKILL.md"), text)
  return readSkill(join(folder, "SKILL.md"))
}

test("a skill is read with its header, also one with a colon left unquoted", () => {
  expect(skill("---\nname: Notes\ndescription: >\n  Take notes\n  well\n---\nBody.\n")).toMatchObject({
    id: "notes",
    name: "Notes",
    description: "Take notes well\n",
    content: "Body.\n",
  })
  expect(skill("---\r\ndescription: Use when: a note\r\n---\r\nBody.")).toMatchObject({ description: "Use when: a note", content: "Body." })
  expect(skill("---\ndescription: [Notes] take them\ndisable-model-invocation: true\n---\n")).toMatchObject({
    description: "[Notes] take them",
    autoinvoke: false,
  })
  expect(skill('---\ndisable-model-invocation: true\nmetadata:\n  opencode/autoinvoke: "yes"\n---\n')).toMatchObject({ autoinvoke: true })
  expect(skill("Just a body.")).toMatchObject({ name: "notes", content: "Just a body." })
})

test("one whose header cannot be read is left out, as OpenCode does", () => {
  expect(skill("---\n\t: [\n---\nBody.\n")).toBeUndefined()
  expect(readSkill(join(root(), "nothing", "SKILL.md"))).toBeUndefined()
})
