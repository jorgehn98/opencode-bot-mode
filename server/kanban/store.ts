// The cards and their timelines, the only thing the board keeps.
import type { Database } from "bun:sqlite"
import type { CardEntry } from "../../contract/types"
import { locked } from "../storage/database"

export interface CardRecord {
  id: string
  title: string
  description: string
  bot: string
  /** "2026-10-27T09:00", on the server's clock. */
  at: string | null
  waits_for: string | null
  /** The session of the bot that has it, once started. */
  session: string | null
  /** The automation that starts it on its date. */
  alarm: string | null
  done: number | null
  /** The session that asked for it, which gets its result; none when the user made it on the board. */
  creator: string | null
  /** What `done` said. */
  result: string | null
}

const COLUMNS = ["id", "title", "description", "bot", "at", "waits_for", "session", "alarm", "done", "creator", "result"] as const

export function cardStore(database: () => Database) {
  let made = false
  const db = () => {
    const open = database()
    if (!made) {
      open.run(
        "CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, bot TEXT NOT NULL, at TEXT, waits_for TEXT, session TEXT, alarm TEXT, done INTEGER, creator TEXT, result TEXT)",
      )
      open.run("CREATE TABLE IF NOT EXISTS card_log (card TEXT NOT NULL, at INTEGER NOT NULL, bot TEXT, kind TEXT NOT NULL, text TEXT NOT NULL)")
      made = true
    }
    return open
  }

  const get = (id: string) => (db().query("SELECT * FROM cards WHERE id = ?").get(id) ?? undefined) as CardRecord | undefined

  return {
    get,
    all: () => db().query("SELECT * FROM cards ORDER BY rowid").all() as CardRecord[],
    waiting: (id: string) => db().query("SELECT * FROM cards WHERE waits_for = ? AND done IS NULL").all(id) as CardRecord[],
    /** Writes the whole card, new or not. */
    save(card: CardRecord) {
      db()
        .query(
          `INSERT INTO cards (${COLUMNS.join()}) VALUES (${COLUMNS.map(() => "?").join()}) ON CONFLICT (id) DO UPDATE SET ${COLUMNS.slice(1)
            .map((column) => `${column} = excluded.${column}`)
            .join()}`,
        )
        .run(...COLUMNS.map((column) => card[column]))
    },
    remove(id: string) {
      db().query("DELETE FROM cards WHERE id = ?").run(id)
      db().query("DELETE FROM card_log WHERE card = ?").run(id)
    },
    /** Takes a card to start it: of two copies of the plugin at once, only one gets it. */
    claim: (card: CardRecord, session: string) =>
      locked(db(), () => {
        const now = get(card.id)
        if (!now || now.session || now.done) return false
        // Changed while its session was being made: what was read of it no longer holds.
        if (now.bot !== card.bot || now.at !== card.at || now.waits_for !== card.waits_for) return false
        db().query("UPDATE cards SET session = ? WHERE id = ?").run(session, card.id)
        return true
      }),
    /** Lets go of a card whose session did not get it, for it to be started again. */
    release(id: string, session: string) {
      db().query("UPDATE cards SET session = NULL WHERE id = ? AND session = ? AND done IS NULL").run(id, session)
    },
    /**
     * Opens a card again in `session`, and returns it as it was. Nothing when meanwhile it was removed,
     * changed bot or was left for a date.
     */
    resume: (card: CardRecord, session: string) =>
      locked(db(), () => {
        const before = get(card.id)
        if (!before || before.bot !== card.bot || (!before.session && !before.done)) return
        db().query("UPDATE cards SET session = ?, done = NULL, result = NULL WHERE id = ?").run(session, card.id)
        return before
      }),
    /** `bot` is who did it; none is the user. */
    note(card: string, bot: string | null, kind: CardEntry["kind"], text = "") {
      db().query("INSERT INTO card_log (card, at, bot, kind, text) VALUES (?, ?, ?, ?, ?)").run(card, Date.now(), bot, kind, text)
    },
    log: (card: string) =>
      db().query("SELECT at, bot, kind, text FROM card_log WHERE card = ? ORDER BY rowid").all(card) as CardEntry[],
  }
}
