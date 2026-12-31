// Settings shared by every bot, in `common/common.json`.
import { join } from "node:path"
import type { CommonSettings, Methods, Tools } from "../../contract/types"
import { read, write } from "../storage/files"
import { model } from "./store"

const DEFAULT_COMPACTION = 60

/** Percentages OpenCode accepts as a buffer and that still leave room to work. */
const validCompaction = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 20 && (value as number) <= 95

const path = (root: string) => join(root, "common", "common.json")

function parse(text: string | undefined): Record<string, unknown> | undefined {
  if (text === undefined) return {}
  try {
    const value = JSON.parse(text)
    return value && typeof value === "object" ? value : undefined
  } catch {
    return undefined
  }
}

/** `common.json`, or nothing when it cannot be read. */
function readCommonFile(root: string) {
  try {
    return parse(read(path(root)))
  } catch {
    return undefined
  }
}

/** A file that cannot be read counts as the defaults. */
export function readCommon(root: string): Omit<CommonSettings, "rules"> & { tools?: Tools } {
  const file = readCommonFile(root)
  return {
    compaction: validCompaction(file?.compaction) ? file.compaction : DEFAULT_COMPACTION,
    review: file?.review === true,
    ...(model(file?.reviewModel) ? { reviewModel: model(file?.reviewModel) } : {}),
    tools: file?.tools as Tools | undefined,
  }
}

/** The rules every bot follows. */
export const commonDirectory = (root: string) => join(root, "common")

/** Call under the database lock. A broken file is left as it is; `false` says nothing was saved. */
export function updateCommon(root: string, changes: Methods["common"]["input"]) {
  if (changes.compaction !== undefined && !validCompaction(changes.compaction)) return false
  const { rules, ...settings } = changes
  if (rules !== undefined) {
    write(join(commonDirectory(root), "AGENTS.md"), rules)
  }
  if (!Object.keys(settings).length) return true
  // A `null` model goes back to each bot's own: it is read as none.
  return patchCommon(root, (file) => ({ ...file, ...settings }))
}

/** Call under the database lock. A broken file is left as it is. */
export function patchCommon(root: string, patch: (file: Record<string, unknown>) => Record<string, unknown>) {
  const previous = read(path(root))
  const file = parse(previous)
  if (!file) return false
  write(path(root), JSON.stringify(patch(file), null, 2) + "\n")
  return true
}
