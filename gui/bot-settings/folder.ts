// A folder's path as a row shows it: the user's own as `~`, and a long one cut at its start, which says least.
const LENGTH = 44

export function shortPath(path: string, home: string) {
  const own = home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path
  return own.length > LENGTH ? `…${own.slice(1 - LENGTH)}` : own
}
