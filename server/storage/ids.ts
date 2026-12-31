// A bot's or a group's identifier is never used again, nor shared between the two: what was filed under
// it, chats and memories included, must not pass to another.
import { readdirSync } from "node:fs"
import { join } from "node:path"

/** Where deleted bots and groups are put aside. */
export const trashDirectory = (root: string) => join(root, "trash")

/** A folder name from what the user typed, not among `taken`. */
export function freeSlug(name: string, fallback: string, taken: ReadonlySet<string>) {
  const slug =
    name
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 40)
      .replace(/^-+|-+$/g, "") || fallback
  for (let n = 1; ; n++) {
    const id = n === 1 ? slug : `${slug}-${n}`
    if (!taken.has(id)) return id
  }
}

function listed(directory: string) {
  try {
    return readdirSync(directory)
  } catch {
    return []
  }
}

/** `used` holds bots whose folder is gone and whose chats are still there. */
export function freeId(root: string, name: string, fallback: string, used: readonly string[] = []) {
  const taken = [join(root, "bots"), join(root, "groups"), trashDirectory(root)].flatMap(listed)
  return freeSlug(name, fallback, new Set([...used, ...taken]))
}

/** Two names that a user would read as the same one. */
export const comparable = (name: string) => name.normalize("NFC").trim().toLocaleLowerCase()
