// Who the bot is and what it remembers, added to every request so that an edit counts from the next
// message. Nothing that is empty is sent.

interface Request {
  system: Array<{ type: "text"; text: string }>
}

export function instructions(bot: {
  /** The rules of every bot, of its group and of its working folder. */
  rules: string[]
  name?: string
  description?: string
  soul?: string
  workdir?: string
  /** Where its settings are, for a bot that does not have the manual. */
  folder?: string
  /** The Engram project, for a bot that has Engram. */
  project?: string
  memory?: string
  /** Whether a daily review rewrites that memory. */
  reviewed?: boolean
}) {
  const memory = bot.memory?.trim()
  return [
    ...bot.rules.map((rules) => rules.trim()),
    bot.name && `Your name is ${bot.name}.`,
    bot.description,
    bot.soul?.trim(),
    bot.workdir && `Your working folder is ${bot.workdir}: commands, searches and relative paths start there.`,
    bot.folder &&
      `Your settings are the files in ${bot.folder} (bot.json, SOUL.md, MEMORY.md): change them when the user asks you to.`,
    bot.project &&
      `Long-term memory is in Engram, under the project "${bot.project}". Search it before answering about earlier work; search other projects only if yours has nothing, and say which project it came from.`,
    memory && `Always keep in mind (MEMORY.md; add to it only when the user asks${bot.reviewed ? ", and a daily review rewrites it" : ""}):\n\n${memory}`,
  ]
    .filter(Boolean)
    .join("\n\n")
}

export function addIdentity(request: Request, text: string) {
  if (text) request.system.push({ type: "text", text })
}
