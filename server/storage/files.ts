// Whole-file writes that never leave half a file.
import { randomUUID } from "node:crypto"
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"

export function read(path: string) {
  try {
    return readFileSync(path, "utf8")
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
    throw error
  }
}

/** Where a path really leads, or the path itself when it leads nowhere yet. */
export function realPath(path: string) {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

/** A link is replaced, never followed: what it points at stays as it is. */
export function write(path: string, text: string) {
  if (read(path) === text) return
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.${randomUUID()}.tmp`
  writeFileSync(temporary, text, { mode: 0o600 })
  renameSync(temporary, path)
}
