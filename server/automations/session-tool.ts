// A new session of a bot for each run of an automation. OpenCode's own way, `to: { subagent }`, starts a
// child session, which has no composer: the user could not answer in it.
import { randomUUID } from "node:crypto"
import { NOT_IN_HOME_MEMORY } from "../memory/review"
import { AUTOMATION_SESSION } from "./inbox"

export const addSessionTool = (
  ctx: any,
  bot: { id: string; directory: () => string; model: () => { providerID: string; id: string } | undefined },
) =>
  ctx.tool.transform((editor: any) => {
    editor.namespace({ name: "bots", description: "Bot mode" })
    editor.add({
      name: "new_session",
      description:
        "Opens a new session of this bot and sends it a prompt. For an automation that must start a new session on every run, create it with the action { type: \"code\", code: \"await tools.bots.new_session(input.args); return\", args: { title, prompt } }.",
      input: {
        type: "object",
        properties: { title: { type: "string" }, prompt: { type: "string" } },
        required: ["title", "prompt"],
        additionalProperties: false,
      },
      options: { namespace: "bots", codemode: true },
      execute: async ({ title, prompt }: { title: string; prompt: string }, context: { sessionID: string }) => {
        const creator = await ctx.session.get({ sessionID: context.sessionID })
        const id = AUTOMATION_SESSION + randomUUID().replaceAll("-", "")
        const model = bot.model() ?? creator.model
        await ctx.session.create({
          id,
          title,
          location: { directory: bot.directory() },
          metadata: { ...NOT_IN_HOME_MEMORY, bots: { bot: bot.id } },
          ...(creator.agent ? { agent: creator.agent } : {}),
          ...(model ? { model } : {}),
        })
        // As OpenCode delivers the prompt of its own automations.
        await ctx.session.synthetic({ sessionID: id, text: prompt, description: title })
        return { content: `Opened the session ${id}` }
      },
    })
  })
