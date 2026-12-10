import type {Bridge} from '../horizon/bridge'
import {app, com} from '../lexicons'
import {postPath, postUri} from '../lib/paths'
import type {PostRef} from '../lib/post-ref'

/** Where a post typed into a search box is: its page, or why it can't be found. */
export type PostRefPlace = {href: string; did: string} | {missing: string}

/*
 * The account looked up first (a handle to its DID), then its public post;
 * failing that, for a kryphocron member, its kryphocron post (that page
 * shows it only if you may see it). The handle is resolved, not read as a
 * profile: a profile answer waits on its block and label checks, which
 * this doesn't need.
 */
export async function placeOfPostRef(bridge: Bridge, r: PostRef): Promise<PostRefPlace> {
  const av = bridge.clients.appviewClient
  const did = r.actor.startsWith('did:')
    ? r.actor
    : ((await av.call(com.atproto.identity.resolveHandle, {handle: r.actor} as never).catch(() => undefined)) as {did?: string} | undefined)?.did
  if (!did) return {missing: 'No account has that handle.'}
  const uri = postUri(did, r.rkey)
  const found = ((await av.call(app.bsky.feed.getPosts, {uris: [uri]} as never).catch(() => undefined)) as {posts?: unknown[]} | undefined)?.posts?.length
  if (found || !bridge.source()) return {href: postPath(uri), did}
  return {href: postPath(postUri(did, r.rkey, true)), did}
}
