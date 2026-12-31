// What bots can be given: only what is in their folder, the root. OpenCode reads its `opencode.json` for every
// bot folder under it, and finds what is in its `plugins` through a link from its `.opencode`.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, watch } from "node:fs"
import { join } from "node:path"
import { realPath } from "../storage/files"

/** The files OpenCode reads in a folder. */
const CONFIG = ["opencode.json", "opencode.jsonc"]
const pluginsFolder = (root: string) => join(root, "plugins")
const pluginsLink = (root: string) => join(root, ".opencode", "plugins")

function entries(folder: string) {
  try {
    return readdirSync(folder)
  } catch {
    return []
  }
}

/**
 * Makes the folders, and the link OpenCode finds plugins through. What the user already has there stays,
 * and without the link only plugins that are folders work.
 */
export function prepareOwn(root: string) {
  mkdirSync(join(root, "skills"), { recursive: true })
  mkdirSync(pluginsFolder(root), { recursive: true })
  try {
    mkdirSync(join(root, ".opencode"), { recursive: true })
    if (lstatSync(pluginsLink(root), { throwIfNoEntry: false })) return
    // A junction asks Windows for no rights; it only takes a full path.
    if (process.platform === "win32") symlinkSync(pluginsFolder(root), pluginsLink(root), "junction")
    else symlinkSync(join("..", "plugins"), pluginsLink(root))
  } catch (error) {
    console.error(`opencode-bot-mode: could not link ${pluginsFolder(root)}`, error)
  }
}

const linked = (root: string) => existsSync(pluginsLink(root)) && realPath(pluginsLink(root)) === realPath(pluginsFolder(root))

/** A folder or file to watch; with names, only what happens to those in it counts. */
export type Watched = [path: string, names?: string[]]

/** Calls `changed` once after anything in `list` changes. The list is read again then, and on `follow`. */
export function watchFolders(list: () => Watched[], changed: () => void) {
  let soon: ReturnType<typeof setTimeout> | undefined
  const later = () => {
    clearTimeout(soon)
    soon = setTimeout(() => {
      follow()
      changed()
    }, 50)
  }
  const watched = ([path, names]: Watched) => {
    try {
      const watcher = watch(path, (_, file) => {
        if (!names || !file || names.includes(String(file))) later()
      })
      watcher.on("error", () => {})
      return [watcher]
    } catch {
      return []
    }
  }
  let watchers: ReturnType<typeof watched> = []
  let stopped = false
  const close = () => {
    for (const watcher of watchers) watcher.close()
  }
  const follow = () => {
    close()
    if (!stopped) watchers = list().flatMap(watched)
  }
  follow()
  const stop = () => {
    stopped = true
    clearTimeout(soon)
    close()
  }
  return { follow, stop }
}

/** Calls `changed` once after what bots can be given changes. */
export function watchOwn(root: string, changed: () => void) {
  // Each skill's folder too, for its words, also when it is a link. Which there are changes.
  const list = (): Watched[] => [
    [root, CONFIG],
    ...[join(root, "skills"), pluginsFolder(root), ...ownSkills(root)].map((folder): Watched => [folder]),
  ]
  return watchFolders(list, changed).stop
}

/** A configuration file, or nothing if it is not there or is not JSON with comments. */
function read(path: string): any {
  try {
    const text = readFileSync(path, "utf8")
      .replace(/("(?:\\.|[^"\\\n])*")|\/\/.*|\/\*[\s\S]*?\*\//g, (_, string) => string ?? " ")
      .replace(/("(?:\\.|[^"\\\n])*")|,(?=\s*[}\]])/g, (_, string) => string ?? "")
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const configs = (root: string) => CONFIG.map((name) => read(join(root, name)))

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value)

/** The MCP servers of the root's `opencode.json`, by name. */
export function ownConnectors(root: string) {
  const names = configs(root).flatMap((config) =>
    record(config?.mcp?.servers) ? Object.entries(config.mcp.servers).flatMap(([name, value]) => (record(value) ? [name] : [])) : [],
  )
  return [...new Set(names)].sort()
}

/** Skills made for bots. */
export function ownSkills(root: string) {
  const folder = join(root, "skills")
  return entries(folder)
    .map((name) => join(folder, name))
    .filter((path) => existsSync(join(path, "SKILL.md")))
}

/** The npm and Git plugins the root's `opencode.json` names. Those in files or folders go in `plugins`. */
function packages(root: string) {
  return configs(root).flatMap((config) =>
    (Array.isArray(config?.plugins) ? (config.plugins as unknown[]) : []).flatMap((entry) => {
      const named = record(entry) ? entry.package : entry
      // Not one taken out, nor a path.
      return typeof named === "string" && !/^([-./]|file:|[A-Za-z]:)/.test(named) ? [named] : []
    }),
  )
}

/** Those in `plugins`, as OpenCode finds them: a folder, or a `.ts` or `.js` file. */
function folderPlugins(root: string) {
  const folder = pluginsFolder(root)
  return entries(folder)
    .map((name) => join(folder, name))
    .filter((path) => {
      const found = statSync(path, { throwIfNoEntry: false })
      return found?.isDirectory() || (found?.isFile() && /\.[jt]s$/.test(path))
    })
}

/** Every plugin bots can be given: its path, or its package. */
export const ownPlugins = (root: string) => [...new Set([...folderPlugins(root), ...packages(root)])].sort()

/**
 * How a bot's configuration gets each of its plugins: `listed` ones it has to name, `found` ones OpenCode
 * loads from the root itself and only have to be allowed. Never both, or one would run twice.
 */
export function pluginLoading(root: string, plugins: readonly string[]) {
  const inFolder = new Set(folderPlugins(root))
  const link = linked(root)
  const listed: string[] = []
  const found: string[] = []
  for (const plugin of plugins) {
    // A package is allowed by the name npm installs it under, without its version.
    if (!inFolder.has(plugin)) found.push(plugin.replace(/^((?:@[^/]+\/)?[^@/:]+)@[^:]*$/, "$1"))
    else if (link) found.push(join(pluginsLink(root), plugin.slice(pluginsFolder(root).length + 1)))
    else listed.push(plugin)
  }
  return { listed, found }
}
