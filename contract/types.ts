// The shapes both parts exchange. Free of imports, so the interface can read them.
export interface ModelChoice {
  providerID: string
  id: string
  /** The reasoning effort; without one, the model's own default. */
  variant?: string
}

export interface BotSummary {
  id: string
  name: string
  description: string
  directory: string
  /** Its `bot.json` cannot be read; only `id` and `directory` are trustworthy. */
  broken?: boolean
  /** The model chosen for it, which its new sessions start on. */
  model?: ModelChoice
  /** The group its `bot.json` names, even if that group is gone. */
  group?: string
  /** The folder it works in, when it is not its own. */
  workdir?: string
}

export interface GroupSummary {
  id: string
  name: string
  rules?: string
}

/** What a level of settings assigns, or what a bot takes out of what reaches it: library identifiers. */
export interface Tools {
  skills?: string[]
  connectors?: string[]
  plugins?: string[]
}

export interface ToolLevels {
  /** For every bot. */
  common?: Tools
  /** For the bot's group, if it has one that exists. */
  group?: Tools
  /** The bot's own. */
  own?: Tools
  /** What the bot takes out of what reaches it. */
  without?: Tools
}

/** One thing that reaches a bot, or would if the bot had not taken it out. */
export interface Received {
  id: string
  /** The widest level that assigns it. */
  from: "common" | "group" | "bot"
  removed?: boolean
}

export type ToolKind = keyof Tools

export interface Library {
  /** What bots can be given: what is in their folder. Skills' folders, MCP servers' names, plugins' paths or packages. */
  skills: string[]
  connectors: string[]
  plugins: string[]
  /** The names of the skills each bot has from the folder it works in, which nobody assigns. */
  folder: Record<string, string[]>
  common: Tools
  groups: Record<string, Tools>
  bots: Record<string, Tools>
  /** What each bot takes out. */
  without: Record<string, Tools>
}

export interface Holders {
  common?: boolean
  groups?: string[]
  bots?: string[]
}

export interface CommonSettings {
  /** Percentage of the context at which bot chats are compacted. */
  compaction: number
  /** Whether each bot's `MEMORY.md` is reviewed daily. */
  review: boolean
  /** The model of that review; without one, each bot's own. */
  reviewModel?: ModelChoice
  /** The text of the common `AGENTS.md`. */
  rules: string
}

/** A session of a bot, as the lists need it. */
export interface SessionSummary {
  id: string
  bot: string
  title: string
  updated: number
  busy: boolean
  failed: boolean
  unseen: boolean
  /** When its last turn ended: OpenCode only takes that exact moment as seen. */
  idle?: number
  unread: boolean
  pinned?: number
  /** Opened by an automation and not answered yet. */
  inbox?: boolean
}

/** One line of a card's timeline. */
export interface CardEntry {
  at: number
  /** Who did it; none is the user. */
  bot: string | null
  kind: "created" | "comment" | "passed" | "reopened" | "done"
  /** A comment, or the bot it went to. */
  text: string
}

export interface Card {
  id: string
  title: string
  description: string
  bot: string
  /** "2026-10-27T09:00", on the server's clock, and that moment. */
  at?: string
  due?: number
  /** The card it waits for. */
  waitsFor?: string
  /** The session of the bot that has it, once started. */
  session?: string
  done?: number
  /** That session waits for work of its own in the background, or for a session it wrote to. */
  awaiting?: boolean
  /** What its bot last wrote, on a card started, unfinished and at rest. */
  said?: string
  log: CardEntry[]
}

export interface BotSettings {
  name: string
  description: string
  model?: ModelChoice
  identity: string
  memory?: string
  /** A folder it works in, apart from its own. */
  workdir?: string
  group?: string
  /** Its own skills, connectors and plugins, and what it takes out of what reaches it. */
  tools?: Tools
  without?: Tools
}

/** Only what changes; `null` unsets. */
export type BotChanges = { [K in keyof BotSettings]?: BotSettings[K] | null }

type Nothing = Record<string, never>

export interface Methods {
  list: { input: Nothing; output: { root: string; home: string; bots: BotSummary[]; groups: GroupSummary[]; common: CommonSettings } }
  create: { input: { name: string; description: string }; output: { id: string } }
  /** Creates a group, or with `id` renames it and replaces its rules. */
  group: { input: { id?: string; name?: string; rules?: string }; output: { id: string } }
  /** Deletes a group; its bots are left without one. */
  removeGroup: { input: { id: string }; output: Nothing }
  /** Archives its sessions and puts its folder aside. */
  remove: { input: { id: string }; output: Nothing }
  library: { input: Nothing; output: Library }
  /** Gives a thing to some and takes it from others; whoever is not named keeps what it had. */
  assign: { input: { item: { kind: ToolKind; ref: string }; add?: Holders; remove?: Holders }; output: Nothing }
  get: { input: { id: string }; output: BotSettings & { tools: Tools; without: Tools } }
  update: { input: BotChanges & { id: string }; output: Nothing }
  /** Every bot's sessions that are not archived, or one bot's archived ones. */
  sessions: { input: { archived?: string }; output: { sessions: SessionSummary[] } }
  common: { input: Partial<Omit<CommonSettings, "reviewModel">> & { reviewModel?: ModelChoice | null }; output: Nothing }
  /** The cards of the board; a finished one stays a week. */
  cards: { input: Nothing; output: { cards: Card[] } }
  /**
   * Creates a card, or with `id` changes it; once started, only its words and its bot.
   */
  saveCard: {
    input: { id?: string; title: string; description: string; bot: string; at?: string; waitsFor?: string }
    output: { id: string }
  }
  /** The user's comment, which the bot that has the card reads: it goes on, or does it again. */
  commentCard: { input: { id: string; text: string }; output: Nothing }
  removeCard: { input: { id: string }; output: Nothing }
  /** An image file of the user's, as the address a project icon is saved with. */
  image: { input: { path: string }; output: { url: string } }
}

/** Error types a method may answer with. */
export type BotError =
  | "invalid"
  | "name_taken"
  | "broken"
  | "missing"
