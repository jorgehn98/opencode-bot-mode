// What a bot receives from the three levels of settings. The server builds the bot's folder from it and
// the interface shows it, so there is only this one. It lives here because the interface can only load
// code from its own folder.
import type { Received, ToolLevels, Tools } from "../../contract/types"

function one(kind: keyof Tools, { common, group, own, without }: ToolLevels): Received[] {
  const levels = [
    ["common", common],
    ["group", group],
    ["bot", own],
  ] as const
  const from = new Map<string, Received["from"]>()
  // Each thing once, from the widest level that assigns it.
  for (const [level, tools] of levels) for (const id of tools?.[kind] ?? []) if (!from.has(id)) from.set(id, level)
  return [...from].map(([id, level]) => ({
    id,
    from: level,
    // Taking something out is about what is inherited: what only the bot assigns, it has.
    ...(level !== "bot" && without?.[kind]?.includes(id) ? { removed: true } : {}),
  }))
}

export const received = (levels: ToolLevels): Record<keyof Tools, Received[]> => ({
  skills: one("skills", levels),
  connectors: one("connectors", levels),
  plugins: one("plugins", levels),
})

/** The identifiers that do reach the bot. */
export function kept(levels: ToolLevels): Required<Tools> {
  const all = received(levels)
  const ids = (list: Received[]) => list.filter((item) => !item.removed).map((item) => item.id)
  return { skills: ids(all.skills), connectors: ids(all.connectors), plugins: ids(all.plugins) }
}

/** A bot's own lists after taking something or giving it back. What is inherited is only taken out or
 * given back: what the bot had assigned stays for when it is no longer inherited. */
export function chosen(levels: ToolLevels, kind: keyof Tools, id: string, give: boolean): Required<Pick<ToolLevels, "own" | "without">> {
  const inherited = !!(levels.common?.[kind]?.includes(id) || levels.group?.[kind]?.includes(id))
  const set = (tools: Tools | undefined, on: boolean): Tools => ({
    ...tools,
    [kind]: [...(tools?.[kind] ?? []).filter((other) => other !== id), ...(on ? [id] : [])],
  })
  return {
    own: inherited ? { ...levels.own } : set(levels.own, give),
    without: set(levels.without, !give && inherited),
  }
}
