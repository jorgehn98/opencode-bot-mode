// The only file with measures and positions that depend on how OpenCode lays itself out.
import ui from "@opencode/ui"

/** The height of the window above OpenCode's own menu: the header row and its margin. */
const SIDEBAR_HEADER = 50
/** A plugin's section starts this far below OpenCode's own actions: New session, Home, Search, Automations. */
const SECTION_GAP = 10
/** Those four rows of 28, and the 3 between them. */
const ACTIONS = 121
/** Home: from this window width OpenCode puts its project column beside the sessions. */
const WIDE_HOME = 1024
/** That column and the gap after it, which the slot in the sessions column has to reach back over. */
const HOME_COLUMN = { width: 256, gap: 32 }
/** From Home's `home.main` slot, inside the sessions header, back up to the top of the columns. */
const HOME_HEADER = 40
/** A draft's project row starts this far above the slot under the composer. */
const DRAFT_PROJECT_ROW = 50
/** Settings have fixed measures from 1008 across, and OpenCode's sidebar takes 640 of the window at most. */
const WIDE_SETTINGS = 1648
/**
 * Settings at those measures, seen from where a page starts: its menu is `left` of it, 244 wide inside;
 * the window's top is `above` it; its title is `title` above it, and what follows starts `after` that,
 * the last `fade` of it going from the page's colour to nothing as under a project's header. OpenCode's
 * header is stuck `band` below the top of the page's view, `tight` below `COMPACT` across.
 */
const SETTINGS = { left: 292, menu: 244, above: 100, top: 50, gap: 44, title: 52, after: 56, fade: 24, band: 48, tight: 12 }
const COMPACT = 800
/**
 * The page's panel in a window: OpenCode's sidebar, 240 until the user stretches it, then an 8 margin on each
 * side. `inset` is what OpenCode takes from each side of a plugin's sidebar section, and `top` how far
 * above the `home.main` slot the panel starts. Home's own bars stay over what a plugin draws there: the
 * `foot` of a medium window, and the project picker of a narrow one, under which a page starts `top` above
 * the slot and `bars` short of the window.
 */
const PANEL = { sidebar: 240, inset: 14, margin: 8, top: 96, foot: 44, narrow: { window: 768, top: 64, bars: 92 } }
/** Further out than the panel reaches, which cuts what goes past it. */
export const BLEED = 2000
/** The panel's top-left corner, where a hidden sidebar leaves the button that shows it. */
const TOGGLE = 44
/** OpenCode's scrim behind a dialog; no token gives it. */
const SCRIM = { light: "#00000066", dark: "#00000099" }
/** This plugin's dialogs, which OpenCode draws over what a slot raises. Its own windows go under. */
const DIALOGS = ["automation", "card", "card-edit", "new-bot", "search"]

/** Confirmations and prompts of this plugin that wait for an answer: nothing else tells them apart. */
let prompts = 0
let asked: (() => void) | undefined

export async function overPrompt<T>(open: () => Promise<T>) {
  prompts++
  asked?.()
  const answer = await open()
  prompts--
  asked?.()
  return answer
}

/** Asks before something is deleted. */
export function confirmDelete(ctx: WindowContext, title: string, body: string) {
  const I18n = ctx.GetService("I18n")
  return overPrompt(() =>
    ctx.GetService("Dialog").ConfirmAsync({
      title,
      body,
      confirmLabel: I18n.T("common.delete"),
      cancelLabel: I18n.T("common.cancel"),
      destructive: true,
    }),
  )
}

export function layout(ctx: WindowContext) {
  const Dialog = ctx.GetService("Dialog")
  const Theme = ctx.GetService("Theme")
  const Popover = ctx.GetService("Popover")
  const changed = ctx.CreateSignal()
  asked = () => changed.Fire()
  // A color read as its value does not follow the theme by itself.
  Theme.Changed.Connect(() => changed.Fire())
  let height = 850
  let width = 1300
  let side = PANEL.sidebar

  // Nothing tells a slot how big the window is; the overlay slot does.
  ctx.AddSlot({
    id: "window-size",
    at: "window.overlay",
    render: (_view, props) => {
      if (props.height && props.width && (props.height !== height || props.width !== width)) {
        height = props.height
        width = props.width
        task.defer(() => changed.Fire())
      }
      return null
    },
  })

  const wide = () => width >= WIDE_HOME

  /** A row of Settings' menu, with OpenCode's measures and colours. */
  function menuRow(view: View, entry: MenuRow, role: "tab" | "button") {
    const ink = entry.on ? "text-chrome" : "text-muted"
    return ui.row(
      {
        key: entry.label,
        ...(role === "tab" ? { w: SETTINGS.menu } : {}),
        h: 28,
        px: 6,
        gap: 8,
        align: "center",
        radius: 6,
        fill: entry.on ? "surface-3" : undefined,
        hover: entry.on ? "surface-3" : "surface-1",
        hoverGroup: true,
        role,
        label: entry.label,
        focusable: true,
        onPress: view.Handler(entry.press),
      },
      [
        ui.icon(entry.icon, { size: 16, color: ink, hoverGroupColor: "text-chrome" }),
        ui.text(entry.label, { size: 13, lineHeight: 16, color: ink, hoverGroupColor: "text-chrome" }),
      ],
    )
  }

  /**
   * What is over the page. It has to be raised to cover OpenCode's Home, and what is raised also goes over
   * OpenCode's windows: with one of those open the page is not drawn.
   */
  function over(): "window" | "dialog" | "menu" | undefined {
    if (!Dialog.AnyOpen()) return Popover.IsOpen("menu") ? "menu" : undefined
    return prompts || DIALOGS.some((id) => Dialog.IsOpen(id)) ? "dialog" : "window"
  }

  /** The search of a Settings page, as that of Projects: `ui.field` has no variant that looks like it. */
  function searchBox(view: View, editor: Editor, label: string, clear: string, inset = 16) {
    const lit = editor.Focused() || !!editor.Text()
    // The one color OpenCode makes from another's, which no token gives.
    const tint = Theme.Resolve("surface-2").slice(0, 7)
    return ui.row(
      {
        w: "full",
        h: 36,
        pr: 8,
        gap: 8,
        align: "center",
        radius: 6,
        fill: lit ? "surface-2" : ui.hex(`${tint}99`),
        hover: "surface-2",
        border: editor.Focused() ? "border-focus" : undefined,
        borderWidth: 1,
      },
      [
        ui.box({ pl: inset }, [ui.icon("magnifying-glass", { size: 16, color: "icon-weak" })]),
        ui.field({ editor, label, placeholder: label, variant: "bare", grow: 1, shrink: true, minW: 0 }),
        editor.Text()
          ? ui.iconButton({ icon: "xmark-small", label: clear, size: "small", variant: "ghost-muted", onPress: view.Handler(() => editor.SetText("")) })
          : null,
      ],
    )
  }

  /** A dialog of the plugin is above what a page raises, but its scrim is below. */
  const scrim = (covered: ReturnType<typeof over>) =>
    covered === "dialog"
      ? ui.frame({ pin: { left: 0, right: 0, top: 0, bottom: 0 }, fill: ui.hex(SCRIM[Theme.IsDark() ? "dark" : "light"]), raise: true })
      : null

  /**
   * The fade under a stuck header `top` tall. Hung below its frame: what is inside a sticky frame does not let
   * the page be seen through it. Not under a dialog, whose scrim would not reach it.
   */
  function fade(covered: ReturnType<typeof over>, top: number) {
    if (covered) return null
    const page = Theme.Resolve("bg-base")
    const colors = [ui.hex(page), ui.hex(`${page.slice(0, 7)}00`)]
    return ui.box({ pin: { left: 0, right: 0, top }, h: SETTINGS.fade, gradient: colors, angle: 180 })
  }

  /** A dialog of the plugin is above what a page raises, but its scrim is below; a menu has to take a press first. */
  function layered(view: View, covered: ReturnType<typeof over>) {
    const everywhere = { left: -BLEED, right: -BLEED, top: -400, bottom: -BLEED }
    return [
      covered === "dialog" ? ui.frame({ pin: everywhere, fill: ui.hex(SCRIM[Theme.IsDark() ? "dark" : "light"]), raise: true }) : null,
      // What is raised takes a press before the menu's own backdrop does: this takes it first, and only
      // closes the menu, as a press outside OpenCode's.
      covered === "menu"
        ? ui.frame({ pin: everywhere, raise: true, onPress: view.Handler(Popover.Close), onContextMenu: view.Handler(Popover.Close) })
        : null,
    ]
  }

  /**
   * `fill` from the left of what is centered in the panel out to the panel's edge, all but the corner of
   * OpenCode's button: what is raised would cover it.
   */
  function pastLeft(fill: Color) {
    // With the sidebar hidden, what is centered starts half its width in.
    const beside = narrow() ? 0 : side / 2 - TOGGLE
    return [
      ui.box({ pin: { left: -BLEED, top: narrow() ? 0 : TOGGLE, bottom: 0 }, w: BLEED, fill }),
      beside ? ui.box({ pin: { left: -beside, top: 0 }, w: beside, h: TOGGLE, fill }) : null,
    ]
  }

  /**
   * As wide as the panel and at its top, from Home's `home.main` slot. OpenCode centers Home's columns, and
   * the slot is the second of them: what is as far to one side of it as to the other, past the first, is
   * centered in the panel.
   */
  function centered(children: (UiNode | null)[], more: { h?: number; raise?: boolean } = {}) {
    const first = wide() ? HOME_COLUMN.width + HOME_COLUMN.gap : 0
    const top = narrow() ? -PANEL.narrow.top : -PANEL.top
    return ui.frame({ direction: "row", pin: { left: -(BLEED + first), right: -BLEED, top }, justify: "center", ...more }, [
      ui.col({ w: panelWidth(), h: more.h ?? height, shrink: false }, children),
    ])
  }

  /** What covers OpenCode's Home, and `over` it. `corner` is what shows under the button left uncovered. */
  function cover(view: View, covered: ReturnType<typeof over>, content: UiNode, corner?: Color) {
    const h = height - 100
    return ui.box({ w: "full", h, minH: h }, [
      // Not raised, so the button is over it.
      corner && !narrow() ? centered([ui.box({ pin: { left: -side / 2, top: 0 }, w: TOGGLE, h: TOGGLE, fill: corner })]) : null,
      centered([ui.box({ pin: { left: 0, right: -BLEED, top: -400, bottom: -BLEED }, fill: "bg-base" }), ...pastLeft("bg-base")], { raise: true }),
      content,
      ...layered(view, covered),
    ])
  }

  /** A narrow window has no sidebar beside the page. */
  const narrow = () => width < PANEL.narrow.window

  /**
   * The panel's width with the sidebar in sight. No plugin is told whether the user hid it: then what is
   * drawn this wide is centered, with half the sidebar's width on each side.
   */
  const panelWidth = () => width - (narrow() ? 0 : side) - 2 * PANEL.margin

  return {
    changed,
    over,
    panelWidth,
    pastLeft,
    wide,
    narrow,
    /** How far above the `home.main` slot OpenCode's Home starts. */
    homeTop: () => (narrow() ? PANEL.narrow.top : PANEL.top),
    searchBox,
    /**
     * A Settings page with its description under the title and its search, drawn where OpenCode draws them
     * and stuck there as its header is: its own header, being taller than a project's, would fade over a
     * bot's cards.
     */
    described(text: string, search: UiNode, body: UiNode) {
      const covered = over()
      // From under the title to the end of the search, which is 24 below the description's line.
      const h = 88
      const stickyTop = (width < COMPACT ? SETTINGS.tight : SETTINGS.band) + 20
      return ui.col({ w: "full", mt: -(SETTINGS.title - 20) }, [
        // Not raised with an OpenCode window open, which it would cover.
        ui.frame({ key: "description", direction: "col", w: "full", h, pt: 4, stickyTop, fill: "bg-base", raise: covered !== "window" }, [
          ui.text(text, { w: "full", size: 13, weight: 440, lineHeight: 24, color: "text-muted", wrap: true }),
          ui.col({ w: "full", mt: SETTINGS.fade, px: 1 }, [search]),
          fade(covered, h),
          scrim(covered),
        ]),
        ui.box({ w: "full", h: SETTINGS.fade }),
        body,
      ])
    },
    /**
     * A bot's or a group's page of Settings as a project's: its own menu over Settings', and its name where
     * the page's title is, which a plugin cannot change. Only in a window where the menu always fits.
     */
    settingsMenu: {
      fits: () => width >= WIDE_SETTINGS,
      /** The menu and, beside it, the page: `title` and then `body`. */
      page(view: View, back: MenuRow, tabs: MenuRow[], title: (UiNode | null)[], body: (UiNode | null)[]) {
        // What is raised goes over OpenCode's windows too: with one open nothing is drawn, and Settings'
        // own menu and title show behind it, as Home does under the bots' pages.
        const covered = over()
        const room = ui.col({ w: "full", gap: 16 }, body)
        if (covered === "window")
          return [ui.col({ w: "full", mt: -SETTINGS.title }, [ui.col({ key: "title", w: "full", h: SETTINGS.after }), room])]
        return [
          // It stays where OpenCode's menu stays, which scrolls with the page and never moves.
          ui.frame({ key: "menu", direction: "col", w: "full", h: 0, stickyTop: SETTINGS.above, fill: "bg-base", raise: true }, [
            ui.frame(
              {
                direction: "col",
                pin: { left: -SETTINGS.left, top: -SETTINGS.above },
                w: SETTINGS.left - 4,
                h: height,
                pl: 4,
                pt: SETTINGS.top,
                align: "start",
                fill: "bg-base",
                raise: true,
                // A press between its rows must not reach what is underneath.
                onPress: view.Handler(() => {}),
              },
              [
                menuRow(view, back, "button"),
                ui.col({ mt: SETTINGS.gap, gap: 4 }, tabs.map((tab) => menuRow(view, tab, "tab"))),
                scrim(covered),
              ],
            ),
          ]),
          ui.col({ key: "page", w: "full", mt: -SETTINGS.title }, [
            // Stuck there too: OpenCode's own title stays while the page scrolls.
            ui.frame({ key: "title", direction: "col", w: "full", h: SETTINGS.after - SETTINGS.fade, stickyTop: SETTINGS.above - SETTINGS.title, fill: "bg-base", raise: true }, [
              ui.row({ w: "full", h: SETTINGS.after - SETTINGS.fade, gap: 12, align: "center" }, title),
              fade(covered, SETTINGS.after - SETTINGS.fade),
              scrim(covered),
            ]),
            ui.box({ w: "full", h: SETTINGS.fade }),
            room,
          ]),
        ]
      },
    },
    /**
     * Fills the sidebar from its header to the bottom, in place of OpenCode's: its actions are above
     * plugin sections, so this goes back over them, and its sessions below, pushed out by the height.
     */
    sidebar(view: View, children: (UiNode | null)[]) {
      const h = height - SIDEBAR_HEADER
      // Nothing tells how wide the sidebar is: a square as wide as this section, of rows 1 high, tells how
      // many of them show.
      const measure = ui.box({ key: "measure", pin: { left: 0, right: 0, top: 0 }, aspect: 1, opacity: 0 }, [
        ui.virtualList({
          w: "full",
          h: "full",
          count: 1000,
          estimatedRowHeight: 1,
          version: 0,
          renderRow: () => ui.box({ w: "full", h: 1 }),
          onVisibleRows: view.Handler((event) => {
            const next = event.last! - event.first! + PANEL.inset
            if (next === side) return
            side = next
            changed.Fire()
          }),
        }),
      ])
      return ui.box({ w: "full", h, minH: h, mt: -(SECTION_GAP + ACTIONS) }, [
        measure,
        ui.col({ w: "full", h: "full", gap: 3, scrollY: true, role: "list", fill: "bg-weak" }, children),
      ])
    },
    /**
     * Home in Bots mode. A plugin cannot replace OpenCode's Home, only add to the header of its
     * sessions column: from there this paints over the whole page and draws its own two columns
     * where OpenCode's are. Without a column, the page takes both.
     */
    home(view: View, column: UiNode | null, page: UiNode, top = HOME_HEADER) {
      const covered = over()
      if (covered === "window") return null
      const gap = wide() ? HOME_COLUMN : { width: 200, gap: 16 }
      return cover(
        view,
        covered,
        ui.frame(
          {
            direction: "row",
            pin: { left: wide() ? -(gap.width + gap.gap) : 0, right: 0, top: -top, bottom: 0 },
            gap: gap.gap,
            align: "stretch",
            raise: true,
          },
          [
            column ? ui.col({ w: gap.width, h: "full", gap: 3, scrollY: true }, [column]) : null,
            ui.col({ grow: 1, shrink: true, minW: 0, h: "full", gap: 3, scrollY: true }, [page]),
          ],
        ),
      )
    },
    /** A page from edge to edge of the panel, in place of Home; `corner` is its color at the top left. */
    full(view: View, page: UiNode, corner: Color) {
      const covered = over()
      if (covered === "window") return null
      const h = narrow() ? height - PANEL.narrow.bars : height - 2 * PANEL.margin - (wide() ? 0 : PANEL.foot)
      return cover(view, covered, centered([page], { h, raise: true }), corner)
    },
    /** Puts `controls` over the row where a draft shows its project and folder. */
    draftSelector(controls: UiNode[]) {
      return ui.frame(
        {
          direction: "row",
          w: "full",
          h: 36,
          pl: 14,
          pr: 12,
          align: "center",
          fill: "bg-base",
          // Not raised: it comes after that row, and raised it would go over OpenCode's windows too.
          offset: { x: 0, y: -DRAFT_PROJECT_ROW },
        },
        controls,
      )
    },
  }
}

export interface MenuRow {
  label: string
  icon: IconName
  on?: boolean
  press: () => unknown
}

export type Layout = ReturnType<typeof layout>
