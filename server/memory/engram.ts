// Engram, for the bots that have it: what they save is signed and filed under their project, and they
// search that project unless asked otherwise. The connector itself is the user's own.
import { join } from "node:path"
import { write } from "../storage/files"

/** Tools whose text becomes a memory, and the fields that hold it. What the user said is left as said. */
const TEXT: Record<string, string[]> = {
  mem_save: ["content", "observation"],
  mem_session_summary: ["content"],
  mem_update: ["content"],
  mem_capture_passive: ["content"],
  mem_consolidate: ["new_content"],
  mem_session_end: ["summary"],
  mem_session_finalize: ["summary"],
}
/** Tools that file something under a project: always the bot's. */
const FILES = ["mem_save", "mem_save_prompt", "mem_session_summary", "mem_session_finalize"]
/** Tools that change what is saved: Engram refuses one of another project than the one expected. */
const CHANGES = ["mem_update", "mem_delete", "mem_consolidate"]
/** Tools that look something up: the bot's project unless the model says where. */
const SEARCHES = ["mem_search", "mem_search_prompts", "mem_context", "mem_timeline"]

export function adjustCall<T>(id: string, input: T, bot: { connector: string; project: string; name: string }) {
  // OpenCode names a connector's tool after both.
  const prefix = `${bot.connector}_`
  if (!id.startsWith(prefix) || typeof input !== "object" || input === null) return input
  const tool = id.slice(prefix.length)
  const next: Record<string, unknown> = { ...(input as Record<string, unknown>) }
  const signature = `Bot: ${bot.name}`
  for (const field of TEXT[tool] ?? []) {
    const text = next[field]
    if (typeof text === "string" && !text.trimEnd().endsWith(`\n${signature}`))
      next[field] = `${text.trimEnd()}\n\n${signature}`
  }
  if (FILES.includes(tool) || (SEARCHES.includes(tool) && !next.project && !next.all_projects)) next.project = bot.project
  if (CHANGES.includes(tool)) next.expected_project = bot.project
  return next as T
}

/** Engram only accepts a project it knows about, such as one a folder declares. */
export function declareProject(directory: string, project: string) {
  write(join(directory, ".engram", "config.json"), JSON.stringify({ project_name: project }, null, 2) + "\n")
}
