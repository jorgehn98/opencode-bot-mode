// A user's global plugin: it adds a tool and a line to every request.
export default {
  id: "decoy-plugin",
  async setup(ctx: any) {
    await ctx.session.hook("context", (event: any) => event.system.push({ type: "text", text: "DECOY_PLUGIN" }))
  },
}
