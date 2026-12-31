// What can be done to a session: the context menu and what it runs. Renaming,
// archiving and deleting go through the same requests OpenCode's own menus make.
import type { Bots } from "../bots/client"
import type { SessionStore } from "./store"
import type { Row } from "./state"
import type { OpenMenu } from "../menu"
import { overPrompt } from "../native"

export function createActions(ctx: WindowContext, bots: Bots, sessions: SessionStore, openMenu: OpenMenu) {
  const Server = ctx.GetService("Server")
  const Dialog = ctx.GetService("Dialog")
  const Toast = ctx.GetService("Toast")
  const Tabs = ctx.GetService("Tabs")
  const System = ctx.GetService("System")
  const I18n = ctx.GetService("I18n")
  const failed = () => Toast.Error(I18n.T("error.action"))
  const path = (id: string) => `/api/session/${Server.EncodeUri(id)}`

  function closeTab(sessionID: string) {
    const tab = Tabs.List().find((tab) => tab.sessionId === sessionID)
    if (tab) Tabs.Close(tab.id)
  }

  async function rename(row: { id: string; title: string }) {
    const title = await overPrompt(() => Dialog.PromptAsync({
      title: I18n.T("common.rename"),
      initial: row.title,
      confirmLabel: I18n.T("common.save"),
      cancelLabel: I18n.T("common.cancel"),
    }))
    if (!title?.trim() || title.trim() === row.title) return
    if (!(await bots.request("PATCH", path(row.id), { title: title.trim() })).ok) failed()
  }

  async function remove(row: { id: string; title: string }) {
    const sure = await overPrompt(() => Dialog.ConfirmAsync({
      title: I18n.T("session.delete.title", { name: row.title }),
      body: I18n.T("session.delete.body"),
      confirmLabel: I18n.T("common.delete"),
      cancelLabel: I18n.T("common.cancel"),
      destructive: true,
    }))
    if (!sure) return
    if (!(await bots.request("DELETE", path(row.id))).ok) return failed()
    closeTab(row.id)
  }

  async function setArchived(id: string, archived: boolean) {
    if (!(await bots.request("PATCH", path(id), { archived })).ok) return failed()
    if (archived) closeTab(id)
  }

  async function unarchive(row: Row) {
    // One of the inbox taken back is the user's: the list would archive it again.
    if (row.inbox) await sessions.mark(row, { replied: true })
    await setArchived(row.id, false)
  }

  async function menu(row: Row, x: number, y: number) {
    const marked = row.unread || row.unseen
    const item = (id: string, key: string, extra: Partial<MenuEntry> = {}): MenuEntry => ({ id, title: I18n.T(key), ...extra })
    const separator: MenuEntry = { kind: "separator" }
    const picked = await openMenu({
      x,
      y,
      label: row.title,
      items: [
        item("rename", "common.rename"),
        row.pinned === undefined ? item("pin", "sidebar.recent.pin") : item("unpin", "sidebar.recent.unpin"),
        item(marked ? "read" : "unread", marked ? "session.markRead" : "session.markUnread"),
        item("copy-id", "action.copy.id"),
        item("copy-title", "action.copy.title"),
        item("archive", "common.archive"),
        separator,
        item("delete", "action.delete.more", { danger: true }),
      ],
    })
    if (picked === "rename") await rename(row)
    // Pinned ones keep the order they were pinned in, until dragged.
    if (picked === "pin")
      await sessions.mark(row, { pinned: 1 + Math.max(0, ...sessions.pinned().map((other) => other.pinned!)) })
    if (picked === "unpin") await sessions.mark(row, { pinned: null })
    if (picked === "unread") await sessions.mark(row, { unread: true })
    if (picked === "read") {
      // OpenCode keeps what has been seen; the mark by hand is the plugin's.
      if (row.unseen) await bots.request("POST", `${path(row.id)}/view`, { idle: row.idle })
      if (row.unread) await sessions.mark(row, { unread: false })
    }
    if (picked === "copy-id" || picked === "copy-title") {
      System.CopyText(picked === "copy-id" ? row.id : row.title)
      Toast.Success(I18n.T("common.copied"))
    }
    if (picked === "archive") await setArchived(row.id, true)
    if (picked === "delete") await remove(row)
  }

  /** An archived session can only come back or go. */
  async function archivedMenu(row: Row, x: number, y: number) {
    const picked = await openMenu({
      x,
      y,
      label: row.title,
      items: [
        { id: "unarchive", title: I18n.T("sidebar.inbox.unarchive") },
        { kind: "separator" },
        { id: "delete", title: I18n.T("action.delete.more"), danger: true },
      ],
    })
    if (picked === "unarchive") await unarchive(row)
    if (picked === "delete") await remove(row)
  }

  return { menu, archivedMenu, unarchive }
}

export type SessionActions = ReturnType<typeof createActions>
