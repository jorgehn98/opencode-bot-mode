// A fake OpenAI-compatible model that keeps every request, so scenarios can read what a bot really sends.
import { appendFileSync } from "node:fs"

export interface ModelRequest {
  model: string
  reasoning_effort?: string
  messages: Array<{ role: string; content: unknown }>
  tools?: Array<{ function: { name: string; description?: string } }>
}

const SUMMARY = [
  "## Objective", "## Requirements", "## Decisions", "## Work State", "### Completed", "### Active",
  "### Blocked", "## Next Move", "## Relevant Files", "## Important Context",
]
  .map((heading) => `${heading}\n- RESUMEN`)
  .join("\n")

const call = (id: number, name: string, args: object) => ({
  index: 0,
  id: `call_${id}`,
  type: "function",
  function: { name, arguments: JSON.stringify(args) },
})

/** A message's own text, whether it came as one string or in parts. */
const textOf = (content: unknown) =>
  typeof content === "string" ? content : (content as Array<{ text?: string }>).map((part) => part.text ?? "").join("\n")

export function startModel(port: number) {
  const requests: ModelRequest[] = []
  const server = Bun.serve({
    port,
    hostname: "127.0.0.1",
    async fetch(request: Request) {
      if (!request.url.includes("chat/completions")) return Response.json({})
      const body = (await request.json()) as ModelRequest
      requests.push(body)
      appendFileSync("/out/requests.jsonl", JSON.stringify(body) + "\n")
      const chunk = (choices: unknown[], extra = {}) =>
        `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: body.model, choices, ...extra })}\n\n`
      // The plugin's review of a MEMORY.md: it keeps what it was told to remember last.
      const reviewing = textOf(body.messages.at(-1)!.content ?? "").startsWith("Daily review of MEMORY.md")
      // OpenCode only accepts a compaction summary that follows its template.
      const summarizing = /summary template|MUST summarize/.test(JSON.stringify(body.messages.at(-1)))
      const kept = reviewing ? [...textOf(body.messages.at(-1)!.content).matchAll(/RECUERDA (.+)$/gm)].at(-1)?.[1] : undefined
      const text = summarizing ? SUMMARY : reviewing ? (kept ? `- ${kept}` : "UNCHANGED") : `RESPUESTA ${requests.length}`
      // "RUN <code>" as the newest message makes the model run it with Code Mode.
      const last = body.messages.at(-1)!
      const asked = last.role === "user" ? JSON.stringify(last.content) : ""
      const code = !reviewing && last.role === "user" ? textOf(last.content).match(/RUN (.+)$/m)?.[1] : undefined
      // "DIRECT <tool> <input>" makes it call a tool that is not reached through Code Mode.
      // With "REPEAT <n>" before it, the call is made n times in the same turn.
      const from = body.messages.findLastIndex((m) => m.role === "user")
      const prompt = from < 0 ? "" : textOf(body.messages[from]!.content)
      const times = Number(prompt.match(/^\S+ REPEAT (\d+) /)?.[1] ?? 1)
      const made = body.messages.slice(from).filter((m) => m.role === "tool").length
      const direct = last.role === "user" || made < times ? prompt.match(/DIRECT (\S+) (\{.*\})$/m) : null
      const tool = code
        ? call(requests.length, "execute", { code })
        : direct
          ? call(requests.length, direct[1]!, JSON.parse(direct[2]!))
          : undefined
      // "BOOM" fails the turn.
      // "DESPACIO" keeps the turn running long enough to cut it.
      if (asked.includes("DESPACIO")) await Bun.sleep(8000)
      if (asked.includes("BOOM")) return Response.json({ error: { message: "refused" } }, { status: 400 })
      return new Response(
        chunk([
          {
            index: 0,
            delta: tool
              ? { role: "assistant", tool_calls: [tool] }
              : { role: "assistant", content: text },
            finish_reason: null,
          },
        ]) +
          chunk([{ index: 0, delta: {}, finish_reason: tool ? "tool_calls" : "stop" }]) +
          // A message that starts with "HEAVY" reports a context three quarters full.
          chunk([], { usage: { prompt_tokens: textOf(last.content ?? "").startsWith("HEAVY") ? 75000 : 100, completion_tokens: 5, total_tokens: 105 } }) +
          "data: [DONE]\n\n",
        { headers: { "content-type": "text/event-stream" } },
      )
    },
  })
  return { requests, stop: () => server.stop(true) }
}
