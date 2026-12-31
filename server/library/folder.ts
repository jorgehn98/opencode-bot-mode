// What a bot has from the folder it works in without being assigned it: the skills and the instructions of that
// folder itself, none from above or below, found and preferred as OpenCode 2.7.0 does.
import { readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import { read, realPath } from "../storage/files"
import type { Watched } from "./own"
import { readSkill } from "./skill-file"

const HOMES = [".claude", ".agents", ".opencode"]
/** Of two skills with a name, the later place wins. */
const PLACES = [".claude/skills", ".agents/skills", ".opencode/skill", ".opencode/skills"]
const IGNORED = ["node_modules", "venv", "__pycache__"]

const stat = (path: string) => {
  try {
    return statSync(path, { throwIfNoEntry: false })
  } catch {}
}

/** More than any real skills folder has: a link may lead anywhere. */
const MOST = 1000

/**
 * A folder's `SKILL.md`, or else what its subfolders have, and at the top every `.md` file too. Links count, but
 * a folder of folders is entered once however many lead to it.
 */
function scan(root: string, seen: string[]): string[] {
  const files: string[] = []
  const entered = new Set<string>()
  const queue = [{ folder: root, depth: 0 }]
  // The queue grows as it is gone through: the nearest folders come first.
  for (const [at, { folder, depth }] of queue.entries()) {
    if (at === MOST) break
    let entries
    try {
      entries = readdirSync(folder, { withFileTypes: true })
    } catch {
      continue
    }
    const found = entries
      .filter(({ name }) => !name.startsWith(".") && !IGNORED.includes(name))
      .map((entry) => {
        const path = join(folder, entry.name)
        return { name: entry.name, path, is: entry.isSymbolicLink() ? stat(path) : entry }
      })
    const skill = found.find((entry) => entry.name === "SKILL.md" && entry.is?.isFile())
    if (skill) {
      seen.push(folder)
      files.push(skill.path)
      continue
    }
    const real = realPath(folder)
    if (entered.has(real)) continue
    entered.add(real)
    seen.push(folder)
    for (const entry of found) {
      if (entry.is?.isDirectory()) {
        if (depth < 6) queue.push({ folder: entry.path, depth: depth + 1 })
      } else if (depth === 0 && entry.is?.isFile() && entry.name.endsWith(".md")) files.push(entry.path)
    }
  }
  return files
}

/** What of the working folder cannot be read is as if it were not there. */
function readable<T>(work: () => T) {
  try {
    return work()
  } catch {}
}

function find(folder: string) {
  const seen: string[] = []
  const files = PLACES.flatMap((place) => scan(join(folder, place), seen).sort())
  return { seen, files }
}

export function folderSkills(folder: string) {
  const skills = find(folder).files.flatMap((file) => readable(() => readSkill(file)) ?? [])
  return [...new Map(skills.map((skill) => [skill.id, skill])).values()]
}

/** The folder's `AGENTS.md`, or without one its `CLAUDE.md`, saying where it comes from as OpenCode does. */
export function folderRules(folder: string) {
  for (const name of ["AGENTS.md", "CLAUDE.md"]) {
    const path = join(folder, name)
    const text = readable(() => read(path))
    if (text !== undefined) return text.trim() ? `Instructions from: ${path}\n${text}` : ""
  }
  return ""
}

/** What to watch for them, the places still to be made included. */
export function folderWatches(folder: string): Watched[] {
  const { seen, files } = find(folder)
  return [
    [folder, HOMES],
    ...HOMES.map((home): Watched => [join(folder, home), ["skills", "skill"]]),
    ...[...seen, ...files].map((path): Watched => [path]),
  ]
}
