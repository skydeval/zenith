import {isPrivatePostUri, PP_COLLECTION} from '#/horizon/private/uri'

const AT = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/

/*
 * Post paths carry the author's DID, not the handle, so opening a thread never
 * waits on a handle lookup. Kryphocron posts use the shared `ppost` segment.
 */
/** at://did/<collection>/rkey -> /profile/<did>/post/<rkey> (or /ppost/) */
export function postPath(uri: string) {
  const m = AT.exec(uri)
  if (!m) return '/'
  const segment = m[2] === PP_COLLECTION ? 'ppost' : 'post'
  return `/profile/${encodeURIComponent(m[1]!)}/${segment}/${encodeURIComponent(m[3]!)}`
}

export function isKryphocron(uri: string) {
  return isPrivatePostUri(uri)
}

export function profilePath(actor: string) {
  return `/profile/${encodeURIComponent(actor)}`
}

export function postUri(actorDid: string, rkey: string, kryphocron = false) {
  return `at://${actorDid}/${kryphocron ? PP_COLLECTION : 'app.bsky.feed.post'}/${rkey}`
}

export function displayName(p: {displayName?: string; handle: string}) {
  return p.displayName?.trim() || p.handle
}

/** at://did/app.bsky.graph.starterpack/rkey -> /starter-pack/did/rkey */
export function starterPackPath(uri: string) {
  const m = AT.exec(uri)
  return m ? `/starter-pack/${encodeURIComponent(m[1]!)}/${encodeURIComponent(m[3]!)}` : '/'
}

/**
 * A link as people copy it: the colons in an account's ID left as they are
 * (did:plc:…), not escaped as %3A. Both open the same page.
 */
export const readableLink = (url: string) => url.replace(/%3A/gi, ':')
