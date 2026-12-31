// A text of the settings, saved when the keyboard leaves it or on Enter, as a project's name in OpenCode.
export function createText(ctx: WindowContext, save: (of: string, text: string) => Promise<boolean>) {
  const editor = ctx.CreateEditor()
  /** Whose text it is. OpenCode keeps what an editor says when it reloads the plugin: until filled, it is nobody's. */
  let shown: string | undefined
  let saved = ""
  /** While a save is on its way, what is read may still be the old value. */
  let saving = 0

  async function commit() {
    const text = editor.Text()
    if (shown === undefined || text === saved) return
    const before = saved
    saved = text
    const of = shown
    saving++
    const done = await save(of, text)
    saving--
    if (!done && of === shown) saved = before
  }
  editor.FocusChanged.Connect((focused) => {
    if (!focused) task.spawn(commit)
  })
  editor.Submitted.Connect(() => task.spawn(commit))

  return {
    editor,
    commit,
    /** Another thing replaces what is typed; the same one only if nothing waits to be saved. */
    fill(of: string, value: string) {
      if (of === shown && (saving || editor.Text() !== saved)) return
      shown = of
      saved = value
      // Only when it differs: setting a text moves the caret to its end.
      if (editor.Text() !== value) editor.SetText(value)
    },
  }
}

export type Text = ReturnType<typeof createText>
