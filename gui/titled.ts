/**
 * A contribution with a title, which OpenCode takes once: it is made again when the language changes.
 */
export function titled(ctx: WindowContext, add: () => Contribution) {
  let made = add()
  ctx.GetService("I18n").Changed.Connect(() => {
    made.Withdraw()
    made = add()
  })
}
