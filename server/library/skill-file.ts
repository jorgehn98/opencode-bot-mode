// A skill of a bot as OpenCode reads a `SKILL.md`. OpenCode's own reading is switched off in bot folders,
// since it would also load the user's skills, which would replace those of the same name of a plugin.
import { basename, join } from "node:path"
import { read } from "../storage/files"

/** An unquoted value with a colon, or text after a tag: other agents take them, and OpenCode does too. */
const LOOSE = /^([A-Za-z_]\w*):[ \t]+(?!["'|>{])(\[[^\]]*\][ \t]*[^\s#].*|[^[\n].*:.*)$/gm

function header(text: string): Record<string, any> | undefined {
  for (const yaml of [text, text.replace(LOOSE, "$1: |-\n  $2")]) {
    try {
      return (Bun.YAML.parse(yaml) ?? {}) as Record<string, any>
    } catch {}
  }
}

/** The words other agents and OpenCode take for yes and no. */
function flag(value: unknown) {
  const word = String(value).trim().toLowerCase()
  if (["true", "yes", "on", "1"].includes(word)) return true
  if (["false", "no", "off", "0"].includes(word)) return false
}

export function readSkill(folder: string) {
  const path = join(folder, "SKILL.md")
  const text = read(path)?.replaceAll("\r\n", "\n")
  if (text === undefined) return
  const [, head = "", content = text] = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text) ?? []
  const data = header(head)
  if (!data) return
  const id = basename(folder)
  const offered = flag(data.metadata?.["opencode/autoinvoke"]) ?? (flag(data["disable-model-invocation"]) ? false : undefined)
  return {
    id,
    name: typeof data.name === "string" ? data.name : id,
    ...(typeof data.description === "string" ? { description: data.description } : {}),
    ...(offered === undefined ? {} : { autoinvoke: offered }),
    path,
    content,
  }
}
