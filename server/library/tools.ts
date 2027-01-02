// Who gets which skill, connector and plugin. Each bot, group and the common settings name them: a skill
// by its folder, a connector by its name, a plugin by its folder or package.
import { basename } from "node:path"
import { kept } from "../../gui/library/effective"
import type { Holders, ToolKind, Tools } from "../../contract/types"
import { patchCommon, readCommon } from "../bots/common"
import { botDirectory, listBots, patchBot, readBot } from "../bots/store"
import { listGroups, patchGroup, readGroup } from "../groups/store"
import { folderSkills } from "./folder"
import { ownConnectors, ownPlugins, ownSkills } from "./own"

/** The connector of this name is the memory. */
export const ENGRAM = "engram"

/** A name goes into a policy, where `*` and `?` would let others in. */
const plain = (name: string) => !/[*?]/.test(name)

/** Settings files are written by hand too: only lists of names count. */
function lists(tools: unknown): Tools {
  const clean: Tools = {}
  for (const kind of ["skills", "connectors", "plugins"] as const) {
    const list = (tools as Tools | undefined)?.[kind]
    if (Array.isArray(list)) clean[kind] = list.filter((name) => typeof name === "string")
  }
  return clean
}

function levelsOf(root: string, file: { group?: string; tools?: unknown; without?: unknown }) {
  return {
    common: lists(readCommon(root).tools),
    group: lists(file.group ? readGroup(root, file.group)?.file.tools : undefined),
    own: lists(file.tools),
    without: lists(file.without),
  }
}

/**
 * What reaches a bot: what it is assigned and is in the bots' folder, since by its name another of the user's would
 * get in. One whose `bot.json` cannot be read gets nothing.
 */
export function toolsOf(root: string, bot: { file?: { group?: string; tools?: Tools; without?: Tools } }) {
  const { skills, connectors, plugins } = kept(bot.file ? levelsOf(root, bot.file) : {})
  const own = (assigned: string[], there: string[]) => assigned.filter((ref) => there.includes(ref))
  const defined = own(connectors, ownConnectors(root)).filter(plain)
  return {
    skills: own(skills, ownSkills(root))
      .filter((path) => plain(basename(path)))
      .map((path) => ({ id: basename(path), path })),
    connectors: defined,
    plugins: own(plugins, ownPlugins(root)).filter(plain),
    memory: defined.includes(ENGRAM),
  }
}

/** The folder whose own skills a bot has: the one it works in, or else its own. */
export const workFolder = (root: string, id: string, file: { workdir?: string }) => file.workdir ?? botDirectory(root, id)

/** Without empty lists; nothing at all when none is left. */
function tidy(tools: Tools) {
  const next = lists(tools)
  for (const kind of ["skills", "connectors", "plugins"] as const) if (!next[kind]?.length) delete next[kind]
  return Object.keys(next).length ? next : undefined
}

/** `tools` with or without `name`. */
function set(tools: unknown, kind: ToolKind, name: string, on: boolean): Tools | undefined {
  const next = lists(tools)
  const rest = (next[kind] ?? []).filter((other) => other !== name)
  next[kind] = on ? [...rest, name] : rest
  return tidy(next)
}

const botFiles = (root: string) =>
  listBots(root).flatMap(({ id }) => {
    const { file } = readBot(root, id)
    return file ? [{ id, file }] : []
  })

/** What bots can be given, and what each level assigns of its own. */
export function assignments(root: string) {
  const bots = botFiles(root)
  return {
    skills: ownSkills(root),
    folder: Object.fromEntries(bots.map(({ id, file }) => [id, folderSkills(workFolder(root, id, file)).map((skill) => skill.id).sort()])),
    connectors: ownConnectors(root),
    plugins: ownPlugins(root),
    common: lists(readCommon(root).tools),
    groups: Object.fromEntries(listGroups(root).map(({ id }) => [id, lists(readGroup(root, id)!.file.tools)])),
    bots: Object.fromEntries(bots.map(({ id, file }) => [id, lists(file.tools)])),
    without: Object.fromEntries(bots.map(({ id, file }) => [id, lists(file.without)])),
  }
}

/** Gives a thing to some and takes it from others; whoever is not named keeps what it had. */
export function assign(root: string, kind: ToolKind, name: string, { add = {}, remove = {} }: { add?: Holders; remove?: Holders }) {
  if (add.common || remove.common)
    patchCommon(root, (file) => ({ ...file, tools: set(file.tools, kind, name, !!add.common) }))
  for (const [holders, on] of [[add.groups, true], [remove.groups, false]] as const)
    for (const group of holders ?? []) patchGroup(root, group, (file) => ({ ...file, tools: set(file.tools, kind, name, on) }))
  for (const { id, file } of botFiles(root)) {
    const on = add.bots?.includes(id) ?? false
    if (!on && !remove.bots?.includes(id)) continue
    // Over the three levels as they are now. What a bot inherits is only taken out of it or given back: what it had
    // of its own stays for when it is no longer inherited.
    const { common, group, own, without } = levelsOf(root, file)
    const inherited = [common, group].some((tools) => tools[kind]?.includes(name))
    patchBot(root, id, (current) => ({
      ...current,
      tools: inherited ? tidy(own) : set(own, kind, name, on),
      without: set(without, kind, name, inherited && !on),
    }))
  }
}
