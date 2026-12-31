// The plugin's state: the bots there have been, their memory's reviews and, in `kanban/store.ts`, the cards. Several copies of the
// plugin write at once, and it also serves as the lock around changes to the bots' files.
import { Database } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import { dirname } from "node:path"

export function openDatabase(path: string) {
  mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path, { create: true })
  db.run("PRAGMA busy_timeout = 5000")
  db.run("PRAGMA journal_mode = WAL")
  db.transaction(() => {
    db.run("CREATE TABLE IF NOT EXISTS used_ids (id TEXT PRIMARY KEY)")
    // `last`: up to when its conversations are reviewed. The row with no bot: since when reviews are on.
    db.run("CREATE TABLE IF NOT EXISTS reviews (bot TEXT PRIMARY KEY, last INTEGER NOT NULL, tried INTEGER NOT NULL DEFAULT 0)")
  }).immediate()
  return db
}

/** Notes that there is a bot with this identifier. */
export function noteBot(db: Database, id: string) {
  db.query("INSERT OR IGNORE INTO used_ids VALUES (?)").run(id)
}

/** Every bot there has been, including ones whose folder is gone. */
export function knownBots(db: Database) {
  return (db.query("SELECT id FROM used_ids").all() as Array<{ id: string }>).map((row) => row.id)
}

/** Notes since when reviews are on, the first time they are. */
export function startReviews(db: Database, now: number) {
  db.query("INSERT OR IGNORE INTO reviews (bot, last) VALUES ('', ?)").run(now)
}

const DAY = 24 * 60 * 60 * 1000
/** A little under the hour between two looks, so that a failed review is tried at the next one. */
const RETRY = 55 * 60 * 1000

/**
 * Takes a bot's review when it is due, a day after the last one, answering with since when. Of several copies
 * of the plugin, only one gets it.
 */
export function dueReview(db: Database, bot: string, now: number): number | undefined {
  return locked(db, () => {
    startReviews(db, now)
    db.query("INSERT OR IGNORE INTO reviews (bot, last) SELECT ?, last FROM reviews WHERE bot = ''").run(bot)
    const taken = db
      .query("UPDATE reviews SET tried = ?1 WHERE bot = ?2 AND ?1 - last >= ?3 AND ?1 - tried >= ?4 RETURNING last")
      .get(now, bot, DAY, RETRY) as { last: number } | null
    return taken?.last
  })
}

/** Notes up to when a bot's conversations are reviewed. */
export function reviewed(db: Database, bot: string, at: number) {
  db.query("UPDATE reviews SET last = ? WHERE bot = ?").run(at, bot)
}

/** Runs `work` while no other copy of the plugin can change bots. */
export function locked<T>(db: Database, work: () => T): T {
  return db.transaction(work).immediate()
}
