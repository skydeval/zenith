import type {Bridge} from '../horizon/bridge'
import {app} from '../lexicons'
import {isHidden, isKryphocron} from '../lib/paths'
import type {PostView} from '../types'

/*
 * Single public posts by address, for lines that only need a glance at one
 * (what a reply answers). Asks made in the same moment go out together, up
 * to the AppView's 25 a call, and each post is asked for once.
 */
const known = new Map<string, Promise<PostView | undefined>>()
let queue: Array<{uri: string; done: (p: PostView | undefined) => void}> = []
let flushing = false

export function lookupPost(bridge: Bridge, uri: string): Promise<PostView | undefined> {
  /* prism's posts (kryphocron, hidden) are never the AppView's to look up. */
  if (isKryphocron(uri) || isHidden(uri)) return Promise.resolve(undefined)
  let p = known.get(uri)
  if (!p) {
    p = new Promise((done) => queue.push({uri, done}))
    known.set(uri, p)
    if (!flushing) {
      flushing = true
      setTimeout(() => void flush(bridge), 0)
    }
  }
  return p
}

async function flush(bridge: Bridge) {
  flushing = false
  const batch = queue
  queue = []
  for (let i = 0; i < batch.length; i += 25) {
    const part = batch.slice(i, i + 25)
    try {
      const r = (await bridge.clients.appviewClient.call(app.bsky.feed.getPosts, {uris: part.map((x) => x.uri) as never})) as unknown as {posts: PostView[]}
      const by = new Map(r.posts.map((p) => [p.uri, p]))
      for (const x of part) x.done(by.get(x.uri))
    } catch {
      for (const x of part) {
        known.delete(x.uri)
        x.done(undefined)
      }
    }
  }
}
