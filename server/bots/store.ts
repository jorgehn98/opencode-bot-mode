// A bot is a folder: `bot.json`, `SOUL.md` and the `opencode.json` that isolates it.
import { existsSync, mkdirSync, readdirSync, renameSync } from "node:fs"
import { join, relative, sep } from "node:path"
import type { BotChanges, BotError, ModelChoice, Tools } from "../../contract/types"
import { comparable, freeId, freeSlug, trashDirectory } from "../storage/ids"
import { read, realPath, write } from "../storage/files"

export const GENERAL = "general"

export class BotFailure extends Error {
  constructor(readonly type: BotError) {
    super(type)
  }
}

/** `bot.json`. Fields this version does not know are kept as they are. */
interface BotFile {
  name: string
  description: string
  model?: ModelChoice
  /** Its group's identifier. A group that is gone counts as none. */
  group?: string
  /** Its own skills, connectors and plugins, and what it takes out of what reaches it. */
  tools?: Tools
  without?: Tools
  /** A folder it works in, apart from its own. */
  workdir?: string
  [field: string]: unknown
}

export function botsDirectory(root: string) {
  return join(root, "bots")
}

export function botDirectory(root: string, id: string) {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new BotFailure("missing")
  return join(botsDirectory(root), id)
}

/** The bot whose folder holds `directory`, if any. */
export function botAt(root: string, directory: string) {
  // Real paths: OpenCode may name a folder through a link or through what it points at.
  const [first, ...rest] = relative(realPath(botsDirectory(root)), realPath(directory)).split(sep)
  return first && /^[a-z0-9][a-z0-9-]*$/.test(first) && !rest.includes("..") ? first : undefined
}

export const model = (value: any): ModelChoice | undefined =>
  typeof value?.providerID === "string" && typeof value.id === "string"
    ? { providerID: value.providerID, id: value.id, ...(typeof value.variant === "string" ? { variant: value.variant } : {}) }
    : undefined
const string = (value: unknown) => (typeof value === "string" ? value : undefined)

/** Usable with a name; anything else that is wrong counts as not set. */
function parse(text: string | undefined): BotFile | undefined {
  try {
    const value = JSON.parse(text!)
    if (typeof value?.name !== "string" || !value.name.trim()) return undefined
    return {
      ...value,
      description: string(value.description) ?? "",
      model: model(value.model),
      group: string(value.group),
      workdir: string(value.workdir),
    }
  } catch {
    return undefined
  }
}

/** A bot's files as they are now. `file` is missing when `bot.json` cannot be used. */
export function readBot(root: string, id: string) {
  const directory = botDirectory(root, id)
  let text: string | undefined
  let identity: string | undefined
  let memory: string | undefined
  try {
    text = read(join(directory, "bot.json"))
    identity = read(join(directory, "SOUL.md"))
    memory = read(join(directory, "MEMORY.md"))
  } catch {
    // Unreadable (permissions, a folder in its place): the bot is broken, the others are not.
    text = undefined
  }
  return {
    id,
    directory,
    file: parse(text),
    /** Without its `opencode.json` a bot is not isolated. */
    configured: existsSync(join(directory, "opencode.json")),
    text,
    identity,
    memory,
  }
}

export function listBots(root: string) {
  let entries
  try {
    entries = readdirSync(botsDirectory(root), { withFileTypes: true })
  } catch {
    return []
  }
  return entries
    .filter((entry) => entry.isDirectory() && /^[a-z0-9][a-z0-9-]*$/.test(entry.name))
    .map((entry) => {
      const bot = readBot(root, entry.name)
      return bot.file && bot.configured
        ? {
            id: bot.id,
            directory: bot.directory,
            name: bot.file.name,
            description: bot.file.description,
            ...(bot.file.group ? { group: bot.file.group } : {}),
            ...(bot.file.model ? { model: bot.file.model } : {}),
            ...(bot.file.workdir ? { workdir: bot.file.workdir } : {}),
          }
        : { id: bot.id, directory: bot.directory, name: bot.id, description: "", broken: true }
    })
    .sort((a, b) => Number(b.id === GENERAL) - Number(a.id === GENERAL) || a.name.localeCompare(b.name))
}

/** The name as it will be saved. Two bots cannot share one. */
function checkName(root: string, name: string, self?: string) {
  const clean = name.normalize("NFC").trim()
  if (!clean || clean.length > 60) throw new BotFailure("invalid")
  if (listBots(root).some((bot) => bot.id !== self && comparable(bot.name) === comparable(clean)))
    throw new BotFailure("name_taken")
  return clean
}

function serialize(file: BotFile) {
  return JSON.stringify(file, null, 2) + "\n"
}

/** Writes a bot folder's `opencode.json`. */
type Configure = (directory: string) => void

/** Call under the database lock. */
export function createBot(
  root: string,
  input: { name: string; description: string },
  configure: Configure,
  used: readonly string[] = [],
) {
  const name = checkName(root, input.name)
  const description = input.description.trim()
  mkdirSync(botsDirectory(root), { recursive: true })
  const id = freeId(root, name, "bot", used)
  const directory = botDirectory(root, id)
  mkdirSync(directory)
  // Its isolation first: a bot is never there without it.
  configure(directory)
  write(join(directory, "bot.json"), serialize({ name, description }))
  write(join(directory, "SOUL.md"), "")
  return id
}

/** Every installation has General. Call under the database lock; an existing `bot.json` is left alone. */
export function ensureGeneral(root: string, configure: Configure) {
  const directory = botDirectory(root, GENERAL)
  mkdirSync(directory, { recursive: true })
  if (!existsSync(join(directory, "opencode.json"))) configure(directory)
  if (read(join(directory, "bot.json")) !== undefined) return
  write(join(directory, "bot.json"), serialize({ name: "General", description: "" }))
  if (read(join(directory, "SOUL.md")) === undefined) write(join(directory, "SOUL.md"), "")
}

/** Changes some fields of a `bot.json` that can be read. Call under the database lock. */
export function patchBot(root: string, id: string, patch: (file: BotFile) => BotFile) {
  const bot = readBot(root, id)
  if (!bot.file) throw new BotFailure(bot.text === undefined ? "missing" : "broken")
  write(join(bot.directory, "bot.json"), serialize(patch(bot.file)))
}

/** Takes every bot out of a group. Call under the database lock. */
export function leaveGroup(root: string, group: string) {
  for (const { id } of listBots(root)) {
    const bot = readBot(root, id)
    if (bot.file?.group === group)
      write(join(bot.directory, "bot.json"), serialize({ ...bot.file, group: undefined }))
  }
}

/** Changes what is sent and nothing else; `null` unsets. Call under the database lock. */
export function updateBot(root: string, id: string, { identity, memory, ...changes }: BotChanges) {
  const fields = Object.fromEntries(Object.entries(changes).map(([field, value]) => [field, value ?? undefined]))
  if (typeof changes.name === "string") fields.name = checkName(root, changes.name, id)
  patchBot(root, id, (file) => ({ ...file, ...fields }))
  for (const [file, text] of [["SOUL.md", identity], ["MEMORY.md", memory]] as const)
    if (typeof text === "string") write(join(botDirectory(root, id), file), text)
}

/** Puts a bot's folder aside. Call under the database lock. */
export function trashBot(root: string, id: string) {
  const directory = botDirectory(root, id)
  if (!existsSync(directory)) throw new BotFailure("missing")
  mkdirSync(trashDirectory(root), { recursive: true })
  renameSync(directory, join(trashDirectory(root), freeSlug(id, "bot", new Set(readdirSync(trashDirectory(root))))))
}
