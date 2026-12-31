// Settings are files, which a bot edits like any other. This tells whether any of them changed.
import { readdirSync, statSync } from "node:fs"
import { join } from "node:path"

const FILES = ["bot.json", "SOUL.md", "MEMORY.md", "group.json", "AGENTS.md", "common.json", "SKILL.md"]

/** Compared before and after a turn: every settings file of the bots' folder, and when it was last written. */
export function settingsState(root: string) {
  const inside = (folder: string) => {
    try {
      return readdirSync(folder).map((name) => join(folder, name))
    } catch {
      return []
    }
  }
  const folders = [root, join(root, "common"), ...["bots", "groups", "skills"].flatMap((kind) => inside(join(root, kind)))]
  return JSON.stringify(
    folders.flatMap((folder) => [
      folder,
      ...FILES.map((name) => statSync(join(folder, name), { throwIfNoEntry: false })?.mtimeMs),
    ]),
  )
}
