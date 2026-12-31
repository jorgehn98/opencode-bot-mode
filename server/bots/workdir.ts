// A bot's session lives in its own folder, which is what isolates it: its tools start in the working folder.
import { resolve } from "node:path"

const FIELD: Record<string, string> = { shell: "workdir", glob: "path", grep: "path", read: "path", edit: "path", write: "path" }

export function inFolder(tool: string, input: any, folder: string) {
  // OpenCode expands `~` itself.
  const from = (path: string) => (path.startsWith("~") ? path : resolve(folder, path))
  if (tool === "patch" && typeof input?.patchText === "string") {
    const files = /^(\*\*\* (?:Add File|Update File|Delete File|Move to): )(.+)$/gm
    return { ...input, patchText: input.patchText.replace(files, (_: string, head: string, path: string) => head + from(path.trim())) }
  }
  const field = FIELD[tool]
  if (!field || !input) return input
  // Without a folder, a command or a search starts there; a file has to be named.
  const path = input[field] ?? (["shell", "glob", "grep"].includes(tool) ? "." : undefined)
  return path === undefined ? input : { ...input, [field]: from(path) }
}
