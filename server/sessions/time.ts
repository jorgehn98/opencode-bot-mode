/** A time of a session, which in-process arrives as a date. */
export function millis(time: unknown) {
  return time === undefined || time === null ? undefined : Number((time as any).epochMilliseconds ?? time)
}

export function isBusy(session: { time: { busy?: unknown; idle?: unknown } }) {
  const idle = millis(session.time.idle)
  const busy = millis(session.time.busy)
  return busy !== undefined && (idle === undefined || busy > idle)
}
