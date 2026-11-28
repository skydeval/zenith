/*
 * The site's own clock, read from the `Date` header of a request to the
 * site. Marking notifications seen uses it, so a computer clock that runs
 * fast or slow doesn't mark too much or too little. Browsers hide `Date` on
 * other sites' answers, so only the site itself can tell us the time.
 */

/* `Date` has whole seconds, so a smaller difference is just rounding. */
const IGNORE_BELOW_MS = 2_000
/* An answer that took this long can't place the server's time well enough. */
const SLOWEST_TRIP_MS = 5_000
const RESYNC_MS = 30 * 60_000

let offset = 0

/** Now, on the site's clock (this computer's clock until the first check). */
export const serverNow = () => Date.now() + offset

/**
 * How far the server's clock is ahead of this one, from an answer's `Date`
 * header and when the request went out and came back. Undefined when the
 * answer can't tell: no header, or too slow a trip.
 */
export function clockOffset(dateHeader: string | null, sentAt: number, receivedAt: number): number | undefined {
  if (!dateHeader || receivedAt - sentAt > SLOWEST_TRIP_MS) return undefined
  const server = Date.parse(dateHeader)
  if (!Number.isFinite(server)) return undefined
  /* The header's second could be anywhere within it: take its middle, against the trip's middle. */
  const diff = server + 500 - (sentAt + receivedAt) / 2
  return Math.abs(diff) < IGNORE_BELOW_MS ? 0 : Math.round(diff)
}

async function check(fetchImpl: typeof fetch) {
  try {
    const sentAt = Date.now()
    const res = await fetchImpl('/favicon.svg', {method: 'HEAD', cache: 'no-store'})
    const found = clockOffset(res.headers.get('date'), sentAt, Date.now())
    if (found !== undefined) offset = found
  } catch {
    /* Keep the last offset. */
  }
}

/** Check the site's clock now and every half hour. Returns the stop function. */
export function startServerClock(fetchImpl: typeof fetch = fetch): () => void {
  void check(fetchImpl)
  const timer = setInterval(() => void check(fetchImpl), RESYNC_MS)
  return () => clearInterval(timer)
}
