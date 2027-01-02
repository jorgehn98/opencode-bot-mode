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
