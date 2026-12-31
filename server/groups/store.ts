// A group is a folder: `group.json` and the `AGENTS.md` with the rules of its bots. Which bots belong to
// it is only said by each bot's `bot.json`.
import { existsSync, mkdirSync, readdirSync, renameSync } from "node:fs"
import { join } from "node:path"
import type { GroupSummary, Tools } from "../../contract/types"
import { BotFailure } from "../bots/store"
import { read, write } from "../storage/files"
import { comparable, freeId, freeSlug, trashDirectory } from "../storage/ids"

const ID = /^[a-z0-9][a-z0-9-]*$/

const groupsDirectory = (root: string) => join(root, "groups")

export function groupDirectory(root: string, id: string) {
  if (!ID.test(id)) throw new BotFailure("missing")
  return join(groupsDirectory(root), id)
}

/** `group.json`. Fields this version does not know are kept as they are. */
export interface GroupFile {
  name: string
  tools?: Tools
  [field: string]: unknown
}

/** `undefined`: there is no such group, or its file cannot be used. */
export function readGroup(root: string, id: string) {
  if (!ID.test(id)) return undefined
  const directory = groupDirectory(root, id)
  try {
    const file = JSON.parse(read(join(directory, "group.json"))!)
    if (typeof file?.name !== "string" || !file.name.trim()) return undefined
    return { id, directory, file: file as GroupFile }
  } catch {
    return undefined
  }
}

export function listGroups(root: string): GroupSummary[] {
  let entries: string[]
  try {
    entries = readdirSync(groupsDirectory(root))
  } catch {
    return []
  }
  return entries
    .flatMap((id) => {
      const group = readGroup(root, id)
      return group ? [{ id, name: group.file.name }] : []
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Call under the database lock. */
export function patchGroup(root: string, id: string, patch: (file: GroupFile) => GroupFile) {
  const group = readGroup(root, id)
  if (!group) return
  write(join(group.directory, "group.json"), JSON.stringify(patch(group.file), null, 2) + "\n")
}

/** The rules of a folder of settings, shared or a group's. */
export function readRules(directory: string) {
  try {
    return read(join(directory, "AGENTS.md")) ?? ""
  } catch {
    return ""
  }
}

/** Creates a group, or renames it and replaces its rules. Call under the database lock. */
export function saveGroup(
  root: string,
  input: { id?: string; name?: string; rules?: string },
  used: readonly string[] = [],
) {
  const group = input.id === undefined ? undefined : readGroup(root, input.id)
  if (input.id !== undefined && !group) throw new BotFailure("missing")
  const name = (input.name ?? group?.file.name ?? "").normalize("NFC").trim()
  if (!name || name.length > 60 || /\p{Cc}/u.test(name)) throw new BotFailure("invalid")
  if (listGroups(root).some((group) => group.id !== input.id && comparable(group.name) === comparable(name)))
    throw new BotFailure("name_taken")
  let id = input.id
  if (id === undefined) {
    mkdirSync(groupsDirectory(root), { recursive: true })
    id = freeId(root, name, "group", used)
  }
  const directory = groupDirectory(root, id)
  write(join(directory, "group.json"), JSON.stringify({ ...group?.file, name }, null, 2) + "\n")
  if (input.rules !== undefined) write(join(directory, "AGENTS.md"), input.rules)
  return id
}

/** Puts a group's folder aside, with whatever the user keeps in it. Call under the database lock. */
export function removeGroup(root: string, id: string) {
  const directory = groupDirectory(root, id)
  if (!existsSync(directory)) return
  mkdirSync(trashDirectory(root), { recursive: true })
  renameSync(directory, join(trashDirectory(root), freeSlug(id, "group", new Set(readdirSync(trashDirectory(root))))))
}
