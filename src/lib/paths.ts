import {isPrivatePostUri, PP_COLLECTION} from '#/horizon/private/uri'
import {hiddenPostParts, isHiddenDisplay} from '#/horizon/umbrae/post-uri'

const AT = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/
/** A post in a Private account's space: owner, author, rkey. */
const PRIVATE_POST = /^at:space\/(did:[^/]+)\/tools\.umbrae\.private\/self\/(did:[^/]+)\/app\.bsky\.feed\.post\/([^/]+)$/

/** A post in `owner`'s Private account space by `author`, from its link. */
export function privatePostUri(owner: string, author: string, rkey: string): string {
  return `at:space/${owner}/tools.umbrae.private/self/${author}/app.bsky.feed.post/${rkey}`
}

/*
 * Post paths carry the author's DID, not the handle, so opening a thread never
 * waits on a handle lookup. Kryphocron posts use the `ppost` segment.
 */
/**
 * at://did/<collection>/rkey -> /profile/<did>/post/<rkey> (or /ppost/).
 * A hidden post (Umbrae, `at:space/…`) -> /profile/<author>/hpost/<rkey>:
 * the link never names its group.
 */
export function postPath(uri: string) {
  /* A Private account's post: its owner's own by their public address, anyone else's (a reply inside) by owner and author. */
  const inPrivate = PRIVATE_POST.exec(uri)
  if (inPrivate) {
    const [, owner, author, rkey] = inPrivate as unknown as [string, string, string, string]
    return owner === author
      ? `/profile/${encodeURIComponent(owner)}/post/${encodeURIComponent(rkey)}`
      : `/profile/${encodeURIComponent(owner)}/spost/${encodeURIComponent(author)}/${encodeURIComponent(rkey)}`
  }
  const hidden = isHidden(uri) ? hiddenPostParts(uri) : undefined
  if (hidden) return `/profile/${encodeURIComponent(hidden.author)}/hpost/${encodeURIComponent(hidden.rkey)}`
  const m = AT.exec(uri)
  if (!m) return '/'
  const segment = m[2] === PP_COLLECTION ? 'ppost' : 'post'
  return `/profile/${encodeURIComponent(m[1]!)}/${segment}/${encodeURIComponent(m[3]!)}`
}

export function isKryphocron(uri: string) {
  return isPrivatePostUri(uri)
}

/** A hidden post: a post in an Umbrae group, in a build that shows them. */
export function isHidden(uri: string | undefined) {
  return isHiddenDisplay(uri)
}

/**
 * The author's DID in a post's address, either form: `at://<did>/…`, or a
 * hidden post's `at:space/…` (whose first DID is its group's, not the author's).
 */
export function authorOf(uri: string | undefined): string | undefined {
  if (!uri) return undefined
  const hidden = hiddenPostParts(uri)
  if (hidden) return hidden.author
  return /^at:\/\/([^/]+)\//.exec(uri)?.[1]
}

/** A post's own record key, either form. */
export function rkeyOf(uri: string): string {
  return hiddenPostParts(uri)?.rkey ?? uri.split('/').pop() ?? ''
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

/** at://did/app.bsky.graph.starterpack/rkey -> /starter-pack/did/rkey. */
export function starterPackPath(uri: string) {
  const m = AT.exec(uri)
  return m ? `/starter-pack/${encodeURIComponent(m[1]!)}/${encodeURIComponent(m[3]!)}` : '/'
}

/**
 * A link as people copy it: the colons in an account's ID left as they are
 * (did:plc:…), not escaped as %3A. Both open the same page.
 */
export const readableLink = (url: string) => url.replace(/%3A/gi, ':')
