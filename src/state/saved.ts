import {createRoot, createSignal} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'
import {isHiddenBookmarked, subscribeHiddenBookmarks} from '#/horizon/umbrae/bookmarks'
import {isHiddenPostUri} from '#/horizon/umbrae/post-uri'
import {createStore} from 'solid-js/store'

import type {Bridge} from '../horizon/bridge'
import {setSaved} from '../horizon/extras'
import type {PostView} from '../types'
import {reportWriteError} from './interactions'
import {needAccount} from './guest'

/*
 * Saving posts, shown at once. Kryphocron posts are saved with prism;
 * public ones with the AppView. A failure rolls back. Taps during a
 * write wait for it, then one more write settles on the last tap.
 */
type Entry = {want: boolean; server: boolean; busy: boolean}

const state = createRoot(() => {
  const [entries, setEntries] = createStore<Record<string, Entry>>({})
  return {entries, setEntries}
})

/* Umbrae posts carry no "saved" mark: it's read from the shared store of your Umbrae bookmarks. */
const hiddenVersion = createRoot(() => {
  const [v, setV] = createSignal(0)
  subscribeHiddenBookmarks(() => setV((n) => n + 1))
  return v
})

const base = (post: PostView) => {
  if (isHiddenPostUri(post.uri)) {
    hiddenVersion()
    return !!isHiddenBookmarked(getCurrentClients()?.did, post.uri)
  }
  return !!(post.viewer as {bookmarked?: boolean} | undefined)?.bookmarked
}

export function isSaved(post: PostView) {
  return state.entries[post.uri]?.want ?? base(post)
}

async function sync(bridge: Bridge, post: PostView) {
  for (;;) {
    const e = state.entries[post.uri]
    if (!e || e.busy || e.want === e.server) return
    const want = e.want
    state.setEntries(post.uri, 'busy', true)
    try {
      await setSaved(bridge, post, want)
      state.setEntries(post.uri, {server: want, busy: false})
    } catch (err) {
      state.setEntries(post.uri, (x) => ({...x, want: x.server, busy: false}))
      reportWriteError(want ? 'save that post' : 'remove that post from saved', err)
      return
    }
  }
}

export function toggleSaved(bridge: Bridge, post: PostView) {
  if (!needAccount()) return
  if (!state.entries[post.uri]) state.setEntries(post.uri, {want: base(post), server: base(post), busy: false})
  state.setEntries(post.uri, 'want', (w) => !w)
  void sync(bridge, post)
}
