/*
 * A post named in the search box: `handle/rkey`, `@handle rkey`, a DID
 * in place of the handle, an `at://` address of a post, or a link to one
 * (Bluesky's or any client's `/profile/<actor>/post/<rkey>`). Anything else
 * is an ordinary search.
 */
export type PostRef = {actor: string; rkey: string}

const RKEY = '[A-Za-z0-9._~:-]{1,512}'
/* A handle has a dot (alice.bsky.social); a DID starts did:plc: or did:web:. */
const ACTOR = '(?:did:(?:plc|web):[A-Za-z0-9._:%-]+|[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+)'

const AT_URI = new RegExp(`^at://(${ACTOR})/app\\.bsky\\.feed\\.post/(${RKEY})$`, 'i')
const LINK = new RegExp(`^(?:https?://)?[^/\\s]+/profile/(${ACTOR})/post/(${RKEY})/?(?:[?#].*)?$`, 'i')
const SHORT = new RegExp(`^@?(${ACTOR})(?:/|\\s+)(${RKEY})$`, 'i')

export function parsePostRef(text: string): PostRef | undefined {
  const t = text.trim()
  if (!t || t.length > 700) return undefined
  const m = AT_URI.exec(t) ?? LINK.exec(t) ?? SHORT.exec(t)
  if (!m) return undefined
  const actor = decodeURIComponent(m[1]!)
  const rkey = m[2]!
  /* "post" itself (a link cut short) or a dotted word isn't a record key. */
  if (rkey === 'post' || rkey.includes('.')) return undefined
  return {actor: actor.startsWith('did:') ? actor : actor.toLowerCase(), rkey}
}
