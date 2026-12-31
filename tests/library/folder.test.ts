import { mkdirSync, symlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { expect, test } from "bun:test"
import { folderRules, folderSkills, folderWatches } from "../../server/library/folder"
import { watchFolders } from "../../server/library/own"
import { temporaryFolder } from "../temporary"

const root = temporaryFolder()
const file = (path: string, text: string) => {
  mkdirSync(dirname(join(root(), path)), { recursive: true })
  writeFileSync(join(root(), path), text)
}

test("a folder's own skills, found and preferred as OpenCode does", () => {
  const work = join(root(), "up", "work")
  file("up/.agents/skills/above/SKILL.md", "Above")
  file("up/work/sub/.agents/skills/below/SKILL.md", "Below")
  file("up/work/.agents/skills/both/SKILL.md", "Agents")
  file("up/work/.agents/skills/nested/deep/SKILL.md", "Deep")
  file("up/work/.agents/skills/loose.md", "Loose")
  file("up/work/.opencode/skill/both/SKILL.md", "OpenCode")
  file("outside/linked/SKILL.md", "Linked")
  mkdirSync(join(work, ".claude", "skills"), { recursive: true })
  symlinkSync(join(root(), "outside", "linked"), join(work, ".claude", "skills", "linked"))
  symlinkSync(join(work, ".agents", "skills", "nested", "deep"), join(work, ".claude", "skills", "deep"))
  const found = folderSkills(work)
  expect(found.map((skill) => `${skill.id}:${skill.content}`).sort()).toEqual(["both:OpenCode", "deep:Deep", "linked:Linked", "loose:Loose"])
  expect(found.find((skill) => skill.id === "deep")!.path).toBe(join(work, ".agents", "skills", "nested", "deep", "SKILL.md"))
  expect(folderSkills(join(root(), "nothing"))).toEqual([])
})

test("a folder's instructions: its AGENTS.md, or without one its CLAUDE.md", () => {
  file("AGENTS.md", "Above")
  const work = join(root(), "work")
  file("work/CLAUDE.md", "Claude")
  expect(folderRules(work)).toBe(`Instructions from: ${join(work, "CLAUDE.md")}\nClaude`)
  file("work/AGENTS.md", "Agents")
  expect(folderRules(work)).toBe(`Instructions from: ${join(work, "AGENTS.md")}\nAgents`)
  file("work/AGENTS.md", " \n")
  expect(folderRules(work)).toBe("")
  expect(folderRules(join(root(), "nothing"))).toBe("")
})

test("what cannot be read is as if it were not there, and an empty file is no skill", () => {
  const work = join(root(), "work")
  mkdirSync(join(work, "AGENTS.md"), { recursive: true })
  mkdirSync(join(work, ".agents", "skills", "folder", "SKILL.md"), { recursive: true })
  file("work/CLAUDE.md", "Claude")
  file("work/.agents/skills/empty/SKILL.md", "")
  file("work/.agents/skills/headed/SKILL.md", "---\nname: headed\n---\n")
  expect(folderRules(work)).toBe(`Instructions from: ${join(work, "CLAUDE.md")}\nClaude`)
  expect(folderSkills(work).map((skill) => skill.id)).toEqual(["headed"])
})

test("links in a circle are followed once, and a second name for a skill still counts", () => {
  const skills = join(root(), ".agents", "skills")
  file(".agents/skills/one/SKILL.md", "One")
  for (const name of ["a", "b", "c"]) symlinkSync(skills, join(skills, name))
  symlinkSync(join(skills, "one"), join(skills, "two"))
  expect(folderSkills(root()).map((skill) => skill.id)).toEqual(["one", "two"])
  expect(folderWatches(root()).length).toBeLessThan(12)
})

test("watching, once stopped, does not start again", () => {
  let listed = 0
  const watching = watchFolders(
    () => (listed++, []),
    () => {},
  )
  watching.stop()
  watching.follow()
  expect(listed).toBe(1)
})
