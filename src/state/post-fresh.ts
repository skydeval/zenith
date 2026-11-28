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
export function notePost(post: PostView) {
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

/** Tests only. */
export function resetFreshPosts() {
  latest.clear()
}
