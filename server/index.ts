import { Plugin } from "@opencode/plugin"
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import packageJson from "../package.json" with { type: "json" }
import { BotMode } from "../contract/rpc"
import type { BotChanges, BotError, Methods, SessionSummary, Holders, ToolKind } from "../contract/types"
import { inInbox, stale } from "./automations/inbox"
import { addSessionTool } from "./automations/session-tool"
import { BotFailure, botAt, botDirectory, createBot, ensureGeneral, GENERAL, leaveGroup, listBots, readBot, trashBot, updateBot } from "./bots/store"
import { addIdentity, instructions } from "./bots/identity"
import { commonDirectory, readCommon, updateCommon } from "./bots/common"
import { DELEGATE, delegateDescription, errands } from "./delegation/errands"
import { addNotes, finder, reporter } from "./sessions/report"
import { alone, DENIED, unattended, UNATTENDED } from "./sessions/unattended"
import { isBusy, millis } from "./sessions/time"
import { cardOf } from "../gui/kanban/column"
import { CARD, kanban } from "./kanban/cards"
import { groupDirectory, listGroups, readGroup, readRules, removeGroup, saveGroup } from "./groups/store"
import { folderRules, folderSkills, folderWatches } from "./library/folder"
import { pluginLoading, prepareOwn, watchFolders, watchOwn } from "./library/own"
import { readSkill } from "./library/skill-file"
import { assign, assignments, ENGRAM, toolsOf, workFolder } from "./library/tools"
import { settingsState } from "./configure/settings"
import { syncBotConfig } from "./isolation/config"
import { adjustCall, declareProject } from "./memory/engram"
import { NOT_IN_HOME_MEMORY, reviewer } from "./memory/review"
import { inFolder } from "./bots/workdir"
import { knownBots, locked, noteBot, openDatabase, startReviews } from "./storage/database"
import { realPath } from "./storage/files"
import { botsFolder, dataFolder } from "./storage/folders"

const PLUGIN_ID = "opencode-bot-mode"
const SESSIONS_PER_BOT = 200
/** General's manual of bot mode: a skill, so that it takes no room until read. */
const MANUAL = { id: "manual", path: fileURLToPath(new URL("./configure/manual", import.meta.url)) }
export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const root = botsFolder()
    let database: ReturnType<typeof openDatabase> | undefined
    const db = () => (database ??= openDatabase(join(dataFolder(), "bots.db")))

    /** Where a bot remembers: its group's project, or its own. */
    const projectOf = (bot: ReturnType<typeof readBot>) =>
      (bot.file?.group && readGroup(root, bot.file.group)?.id) || bot.id

    const here = botAt(root, ctx.location.directory)
    const find = finder(ctx)
    /** The skills of the folder this bot works in, followed while its folder is loaded. */
    let working: ReturnType<typeof watchFolders> | undefined
    const delegation = errands(ctx, root)
    const board = kanban(ctx, root, {
      db,
      report: reporter(ctx),
      prepare: (bot) => prepareBot(bot),
      // Registered further down, before anything can call this.
      changed: () => registration.events.emit("cards", {}),
    })
    if (here) {
      const identify = async (event: Parameters<typeof addIdentity>[0]) => {
        const bot = readBot(root, here)
        // A connector the user no longer has gives no memory, and the bot is not told it has one.
        const engram = toolsOf(root, bot).memory && (await ctx.mcp.list()).data.some((server) => server.name === ENGRAM)
        const group = bot.file?.group ? readGroup(root, bot.file.group) : undefined
        addIdentity(
          event,
          instructions({
            rules: [
              readRules(commonDirectory(root)),
              group ? readRules(group.directory) : "",
              bot.file ? folderRules(workFolder(root, here, bot.file)) : "",
            ],
            name: bot.file?.name,
            description: bot.file?.description,
            soul: bot.identity,
            workdir: bot.file?.workdir,
            // General has the manual instead.
            folder: here === GENERAL ? undefined : bot.directory,
            project: engram ? projectOf(bot) : undefined,
            memory: bot.memory,
            reviewed: readCommon(root).review,
          }),
        )
      }
      // The policies of the folder say the same, but OpenCode takes some seconds to apply a new one and until
      // then one of the user's answers to a name no longer in the bots' folder. This runs as it loads them.
      await ctx.mcp.transform((servers) => {
        const allowed = toolsOf(root, readBot(root, here)).connectors
        for (const [name] of servers.list()) if (!allowed.includes(name)) servers.remove(name)
      })
      // The bot's skills. OpenCode's loading of those on disk is switched off in its folder.
      await ctx.skill.transform((skills) => {
        const bot = readBot(root, here)
        const read = (path: string) => readSkill(join(path, "SKILL.md"))
        // Of two with a name the later one stays: the working folder's over an assigned one, the manual over both.
        for (const skill of [
          ...toolsOf(root, bot).skills.map(({ path }) => read(path)),
          ...(bot.file ? folderSkills(workFolder(root, here, bot.file)) : []),
          ...(here === GENERAL ? [read(MANUAL.path)] : []),
        ])
          if (skill) skills.add(skill as Parameters<typeof skills.add>[0])
      })
      working = watchFolders(
        () => {
          const { file } = readBot(root, here)
          return file ? folderWatches(workFolder(root, here, file)) : []
        },
        () =>
          void ctx.skill
            .reload()
            .then(() => registration.events.emit("changed", {}))
            .catch((error) => console.error(`${PLUGIN_ID}: could not follow the skills of the working folder`, error)),
      )
      // What the bot is assigned can change from another folder: its configuration is rewritten, and then this.
      void (async () => {
        for await (const _ of ctx.event.subscribe({ types: ["config.updated"] })) {
          // The working folder may be another now.
          working?.follow()
          await ctx.skill.reload()
        }
      })().catch((error) => console.error(`${PLUGIN_ID}: no longer following the bot's skills`, error))
      await ctx.tool.hook("execute.before", (event) => {
        const bot = readBot(root, here)
        if (bot.file?.workdir) event.input = inFolder(event.tool, event.input, bot.file.workdir)
        if (toolsOf(root, bot).memory)
          event.input = adjustCall(event.tool, event.input, { connector: ENGRAM, project: projectOf(bot), name: bot.file!.name })
      })
      // A fork copies the session's data: neither the pin nor the unread mark is the copy's.
      await ctx.session.hook("fork", async ({ sessionID }) => {
        const session = await ctx.session.get({ sessionID })
        const { pinned, unread, ...marks } = (session.metadata?.bots ?? {}) as Record<string, unknown>
        if (pinned !== undefined || unread !== undefined)
          await ctx.session.update({ sessionID, metadata: { ...session.metadata, bots: marks as Record<string, any> } })
      })
      // What OpenCode would ask about is denied while nobody is there; what the user already allows stays so.
      await ctx.permission.hook("evaluate", async (event) => {
        if (event.effect !== "ask" && event.action !== "question") return
        if (!(await unattended(find, event.sessionID))) return
        event.effect = "deny"
        event.message = DENIED
      })
      await ctx.session.hook("context", async (event) => {
        await identify(event)
        if (await unattended(find, event.sessionID)) {
          delete event.tools.question
          addIdentity(event, UNATTENDED)
        }
        addNotes(event.messages)
        // Who can be asked, as it is now.
        if (event.tools[DELEGATE]) event.tools[DELEGATE].description = delegateDescription(root, here)
        if (event.tools[CARD]) event.tools[CARD].description = board.describe(here)
      })
      await ctx.session.hook("experimental.idle", (event) =>
        board
          .idle(event.sessionID, event.background)
          .catch((error) => console.error(`${PLUGIN_ID}: could not look at what ${event.sessionID} awaits`, error)),
      )
      for (const hook of ["generate", "compaction"] as const)
        await ctx.session.hook(hook, async (event) => {
          await identify(event)
          addNotes(event.messages)
        })
      // Sessions started from OpenCode's own composer learn which bot they belong to, and one the user
      // writes in leaves the inbox.
      await ctx.session.hook("prompt", async (event) => {
        // What a bot or a card sends is not the user writing.
        if (event.metadata?.bots) return
        const session = await ctx.session.get({ sessionID: event.sessionID })
        const replied = alone(session)
        // Every bot session the user writes in is left out of OpenCode's own memory.
        if (session.metadata?.bots && session.metadata.homeMemoryMaintenance && !replied) return
        const bots = { bot: here, ...(session.metadata?.bots as object | undefined), ...(replied ? { replied } : {}) }
        await ctx.session.update({ sessionID: event.sessionID, metadata: { ...session.metadata, ...NOT_IN_HOME_MEMORY, bots } })
      })
      await addSessionTool(ctx, {
        id: here,
        directory: () => readBot(root, here).directory,
        model: () => readBot(root, here).file?.model,
      })
      await delegation.addTool(here, (bot) => prepareBot(bot))
      await board.addTools(here)
    }

    /** This plugin as policies may name it. */
    async function pluginNames() {
      const folder = dirname(dirname(fileURLToPath(import.meta.url)))
      const listed = (await ctx.plugin.list()).data.find((plugin) => plugin.id === PLUGIN_ID)?.source
      const installed = listed?.type === "local" ? listed.path : listed?.type === "package" ? listed.target : undefined
      return { folder, name: packageJson.name, installed }
    }
    type Names = Awaited<ReturnType<typeof pluginNames>>

    /** A bot's folder as it should be, before it gets a session. */
    async function prepareBot(id: string) {
      const names = await pluginNames()
      locked(db(), () => writeConfig(id, names))
    }

    /** Reads the bot as it is now: a removal made a moment ago must not be written back. */
    const writeConfig = (id: string, names: Names) => {
      const bot = readBot(root, id)
      // One removed meanwhile must not come back as a broken one.
      if (!existsSync(bot.directory)) return
      noteBot(db(), id)
      const { skills, connectors, plugins, memory } = toolsOf(root, bot)
      const loading = pluginLoading(root, plugins)
      syncBotConfig(
        bot.directory,
        {
          model: bot.file?.model,
          compaction: readCommon(root).compaction,
          skills: id === GENERAL ? [MANUAL, ...skills.filter((skill) => skill.id !== MANUAL.id)] : skills,
          connectors,
          plugins: loading.listed,
          found: loading.found,
          workdir: bot.file?.workdir,
        },
        names,
      )
      if (memory) declareProject(bot.directory, projectOf(bot))
    }
    const configure = (names: Names) => (directory: string) =>
      syncBotConfig(directory, { compaction: readCommon(root).compaction }, names)
    const general = (names: Names) => locked(db(), () => ensureGeneral(root, configure(names)))

    /**
     * Every bot folder has its configuration, broken bots included, wherever the plugin now lives.
     * Answers with the names of the bots whose folder could not be written.
     */
    async function prepare() {
      const names = await pluginNames()
      const attempt = (what: string, work: () => void) => {
        try {
          work()
        } catch (error) {
          console.error(`${PLUGIN_ID}: could not prepare ${what}`, error)
        }
      }
      attempt("the bots' folders", () => prepareOwn(root))
      attempt(GENERAL, () => general(names))
      for (const bot of listBots(root)) attempt(bot.id, () => locked(db(), () => writeConfig(bot.id, names)))
    }
    await prepare()

    // As OpenCode's own memory: a look every hour while a folder is open, the first one once it has loaded.
    const review = reviewer(ctx, root, db)
    // Only the copy at the bots' root reviews: a bot without a model is reviewed on the default of the folder
    // that asks, and this is the one Settings shows. The others have OpenCode load it, which looks at once:
    // it unloads a folder with no sessions after an hour.
    const atRoot = realPath(ctx.location.directory) === realPath(root)
    const look = () => {
      const reviewing = atRoot ? review() : readCommon(root).review ? ctx.model.default({ location: { directory: root } }) : undefined
      void reviewing?.catch((error) => console.error(`${PLUGIN_ID}: could not review the memories`, error))
      void board.startDue().catch((error) => console.error(`${PLUGIN_ID}: could not look at the board`, error))
    }
    const looks = [setTimeout(look, 5_000), setInterval(look, 60 * 60 * 1000)]

    /** Runs a change to what bots receive, then every folder follows it and the windows are told. */
    const change = async <T>(work: () => T) => {
      const value = locked(db(), work)
      await prepare()
      await registration.events.emit("changed", {})
      return value
    }

    const usable = (id: string) => {
      const bot = readBot(root, id)
      if (!bot.file) throw new BotFailure(bot.text === undefined ? "missing" : "broken")
      return { ...bot, file: bot.file }
    }

    /** OpenCode lets the user move a session to another folder. */
    const atHome = (session: { location: { directory: string } }, directory: string) =>
      realPath(session.location.directory) === realPath(directory)

    const summaries = async (bot: string, archived: boolean): Promise<SessionSummary[]> => {
      const { directory } = usable(bot)
      const listed = (await ctx.session.list({ directory, archived, parentID: null, limit: SESSIONS_PER_BOT })) as any
      const rows: SessionSummary[] = (listed.data as any[]).map((session) => {
        const idle = millis(session.time.idle)
        const { pinned, unread } = session.metadata?.bots ?? {}
        return {
          id: session.id,
          bot,
          title: session.title ?? "",
          updated: millis(session.time.busy) ?? millis(session.time.created)!,
          busy: isBusy(session),
          failed: session.outcome === "failed",
          // An interrupted turn leaves nothing to see, as its event says.
          unseen: session.outcome !== "interrupted" && idle !== undefined && idle > (millis(session.time.viewed) ?? 0),
          ...(idle === undefined ? {} : { idle }),
          unread: unread === true,
          ...(typeof pinned === "number" ? { pinned } : {}),
          ...(inInbox(session) ? { inbox: true } : {}),
        }
      })
      // A card with a date has its session from the start, put away until then: it has nothing to show.
      if (archived)
        return rows.filter((row, at) => !(cardOf(listed.data[at]) && listed.data[at].time.idle === undefined))
      // A card not finished is not finished work, however long its session has been still.
      const kept = new Set(
        (listed.data as any[]).filter((s) => cardOf(s) && board.open(cardOf(s)!)).map((s) => s.id),
      )
      const old = rows.filter((row) => row.inbox && !kept.has(row.id) && stale(row, Date.now()))
      for (const row of old) await ctx.session.update({ sessionID: row.id, archived: true })
      return rows.filter((row) => !old.includes(row))
    }

    const registration = await ctx.rpc.register(BotMode, {
      list: answer(async () => {
        await prepare()
        const { tools, ...common } = readCommon(root)
        return {
          root,
          home: homedir(),
          bots: listBots(root),
          groups: listGroups(root).map((group) => ({ ...group, rules: readRules(groupDirectory(root, group.id)) })),
          common: { ...common, rules: readRules(commonDirectory(root)) },
        }
      }),
      create: answer(async (input: { name: string; description: string }) => {
        const names = await pluginNames()
        const id = locked(db(), () => {
          const id = createBot(root, input, configure(names), knownBots(db()))
          // With what it inherits from the start.
          writeConfig(id, names)
          return id
        })
        await registration.events.emit("changed", {})
        return { id }
      }),
      remove: answer(async ({ id }: { id: string }) => {
        if (id === GENERAL) throw new BotFailure("invalid")
        // A broken bot can go too: only its folder is needed.
        const directory = botDirectory(root, id)
        if (!existsSync(directory)) throw new BotFailure("missing")
        // Its chats stay, archived and stopped. Every one of them: a page at a time, until none is left.
        for (;;) {
          const page = (await ctx.session.list({ directory, archived: false, parentID: null, limit: 200 })) as any
          if (!page.data.length) break
          for (const session of page.data as Array<{ id: string }>) {
            await ctx.session.interrupt({ sessionID: session.id })
            await ctx.session.update({ sessionID: session.id, archived: true })
          }
        }
        locked(db(), () => trashBot(root, id))
        await registration.events.emit("changed", {})
        return {}
      }),
      get: answer(async ({ id }: { id: string }) => {
        const bot = usable(id)
        const { file } = bot
        return JSON.parse(
          JSON.stringify({
            ...file,
            identity: bot.identity ?? "",
            memory: bot.memory ?? "",
            tools: file.tools ?? {},
            without: file.without ?? {},
          }),
        )
      }),
      update: answer(async ({ id, ...changes }: BotChanges & { id: string }) => {
        usable(id)
        const names = await pluginNames()
        locked(db(), () => {
          updateBot(root, id, changes)
          writeConfig(id, names)
        })
        await registration.events.emit("changed", {})
        return {}
      }),
      sessions: answer(async ({ archived }: { archived?: string }) => {
        if (archived) return { sessions: await summaries(archived, true) }
        const each = listBots(root)
          .filter((bot) => !bot.broken)
          .map((bot) =>
            summaries(bot.id, false).catch((error) => {
              console.error(`${PLUGIN_ID}: could not list the sessions of ${bot.id}`, error)
              return []
            }),
          )
        return { sessions: (await Promise.all(each)).flat() }
      }),
      group: answer(async (input: { id?: string; name?: string; rules?: string }) => {
        const id = locked(db(), () => saveGroup(root, input, knownBots(db())))
        await registration.events.emit("changed", {})
        return { id }
      }),
      removeGroup: answer(async ({ id }: { id: string }) => {
        await change(() => {
          leaveGroup(root, id)
          removeGroup(root, id)
        })
        return {}
      }),
      cards: answer(async () => ({ cards: await board.list() })),
      saveCard: answer(async (input: Methods["saveCard"]["input"]) => ({ id: await board.save(input) })),
      commentCard: answer(async (input: Methods["commentCard"]["input"]) => {
        await board.comment(input)
        return {}
      }),
      removeCard: answer(async ({ id }: { id: string }) => {
        await board.remove(id)
        return {}
      }),
      library: answer(async () => assignments(root)),
      assign: answer(async ({ item, ...changes }: { item: { kind: ToolKind; ref: string }; add?: Holders; remove?: Holders }) => {
        await change(() => assign(root, item.kind, item.ref, changes))
        return {}
      }),
      image: answer(async ({ path }: { path: string }) => {
        const extension = path.split(".").at(-1)!.toLowerCase()
        const type = { svg: "svg+xml", jpg: "jpeg", ico: "x-icon" }[extension] ?? extension
        return { url: `data:image/${type};base64,${readFileSync(path).toString("base64")}` }
      }),
      common: answer(async (input: Methods["common"]["input"]) => {
        if (!locked(db(), () => updateCommon(root, input))) throw new BotFailure("invalid")
        await prepare()
        await registration.events.emit("changed", {})
        if (input.review) {
          // The first time it is switched on, that is where it counts from.
          startReviews(db(), Date.now())
          look()
        }
        return {}
      }),
    })

    // A bot configures by editing files: after one of its turns that changed some, every folder follows
    // and the windows are told.
    if (here) {
      let seen = settingsState(root)
      void (async () => {
        const ended = ["session.execution.succeeded", "session.execution.failed", "session.execution.interrupted"] as const
        for await (const event of ctx.event.subscribe({ types: ended })) {
          if (settingsState(root) === seen) continue
          const session = await find((event.data as { sessionID: string }).sessionID)
          if (!session || !atHome(session, readBot(root, here).directory)) continue
          await prepare()
          seen = settingsState(root)
          await registration.events.emit("changed", {})
        }
      })().catch((error) => console.error(`${PLUGIN_ID}: no longer watching the settings`, error))
    }

    // By hand too, what bots can be given changes: a name no longer defined there must not stay allowed.
    const unwatch = watchOwn(root, () =>
      void prepare()
        // A skill's words may be all that changed.
        .then(() => (here ? ctx.skill.reload() : undefined))
        .then(() => registration.events.emit("changed", {}))
        .catch((error) => console.error(`${PLUGIN_ID}: could not follow the bots' folder`, error)),
    )

    return () => {
      looks.forEach(clearTimeout)
      unwatch()
      working?.stop()
      database?.close()
    }
  },
})

/** Turns an expected failure into the method's declared error. */
function answer<Input, Output>(work: (input: Input) => Promise<Output>) {
  return async (input: unknown, context: { error: (type: BotError, message: string, data: {}) => any }) => {
    try {
      return await work(input as Input)
    } catch (error) {
      if (error instanceof BotFailure) return context.error(error.type, error.type, {})
      throw error
    }
  }
}
