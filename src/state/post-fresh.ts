import {createSignal, type Signal} from 'solid-js'

import type {PostView} from '../types'
import {isLensStub} from '../lib/lens-stub'

/*
 * The newest copy of each post, shared by every column. A post shown in two
 * columns was fetched at two different times (a notification an hour ago, a
 * thread just now), so their counts differ. Each card hands in the copy it
 * was given; a copy not seen before is newer than the ones before it, and
 * every card showing that post reads its counts and the viewer's like and
 * repost from it. A copy seen before (from a cache, re-rendered) changes
 * nothing.
 */
const seen = new WeakSet<object>()
const latest = new Map<string, Signal<PostView>>()

/** Hand in a copy of a post, as a card receives it. */
/*
 * The DID behind each handle seen on a post. When a handle stops resolving
 * (changed, or its check is failing), a profile opened by it can still be
 * read by the DID the post carried.
 */
const didByHandle = new Map<string, string>()
export const didSeenFor = (handle: string) => didByHandle.get(handle.toLowerCase())

export function notePost(post: PostView) {
  if (post.author?.handle && post.author.did && post.author.handle !== 'handle.invalid') didByHandle.set(post.author.handle.toLowerCase(), post.author.did)
  /* A Thread Lens stand-in is never a post's newest copy. */
  if (seen.has(post) || isLensStub(post)) return
  seen.add(post)
  const s = latest.get(post.uri)
  if (s) s[1](() => post)
  else latest.set(post.uri, createSignal(post, {equals: false}))
}

/** The newest copy of this post. Reactive. */
export function freshPost(post: PostView): PostView {
  return latest.get(post.uri)?.[0]() ?? post
}

/** The newest copy of a post already seen anywhere, by its address (kryphocron posts included). Not reactive. */
export function seenPost(uri: string): PostView | undefined {
  return latest.get(uri)?.[0]()
}

/** Tests only. */
export function resetFreshPosts() {
  latest.clear()
}
