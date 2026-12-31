// The bots under their groups, as every list shows them.
import type { BotSummary, GroupSummary } from "../../contract/types"

/** One section per group that has bots, then the rest. Without groups there is a single unnamed one. */
export function grouped(bots: BotSummary[], groups: GroupSummary[]) {
  const sections = groups.map((group) => ({
    id: group.id,
    name: group.name as string | undefined,
    bots: bots.filter((bot) => bot.group === group.id),
  }))
  const rest = bots.filter((bot) => !groups.some((group) => group.id === bot.group))
  return [...sections, { id: "", name: undefined, bots: rest }].filter((section) => section.bots.length)
}
