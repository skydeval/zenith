const POST_URI = /^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/

/*
 * Post paths carry the author's DID, not the handle, so opening a thread never
 * waits on a handle lookup.
 */
/** at://did/app.bsky.feed.post/rkey -> /profile/<did>/post/<rkey> */
export function postPath(uri: string) {
  const m = POST_URI.exec(uri)
  if (!m) return '/'
  return `/profile/${encodeURIComponent(m[1]!)}/post/${encodeURIComponent(m[2]!)}`
}

export function profilePath(actor: string) {
  return `/profile/${encodeURIComponent(actor)}`
}

export function postUri(actorDid: string, rkey: string) {
  return `at://${actorDid}/app.bsky.feed.post/${rkey}`
}

export function displayName(p: {displayName?: string; handle: string}) {
  return p.displayName?.trim() || p.handle
}
