/*
 * The composer's Hidden mode (Umbrae design §7.3, §15): whether the open
 * compose is Hidden, and the group it goes to. Kept apart from the
 * Public/Private record (`private/composer/state.ts`) so nothing that reads
 * that record changes; choosing Hidden sets that record to Public, so no
 * kryphocron machinery runs, and this one decides the write path.
 *
 * One record, living as long as the composer (reset when a compose session
 * starts and ends).
 */

import {useSyncExternalStore} from 'react'

/** The only-me group, created on first use. */
export const ONLY_ME = 'only-me'

/** The account's approved followers (v0.4.2), their group made on first use. */
export const FOLLOWERS = 'followers'

/** A community feed a post is sent to, by strong ref. */
export type FeedRef = {uri: string; cid: string}

export type HiddenCompose = {
  hidden: boolean
  /**
   * A group's ref (a community's space too, v0.7.0), {@link ONLY_ME},
   * {@link FOLLOWERS}, or undefined while none is chosen.
   */
  group: string | undefined
  /**
   * The community feeds the thread's first post is sent to (at most 3, all
   * in the chosen community). Cleared when the audience changes.
   */
  feeds: FeedRef[]
}

const NO_FEEDS: FeedRef[] = []
const OFF: HiddenCompose = {hidden: false, group: undefined, feeds: NO_FEEDS}

let state: HiddenCompose = OFF
const listeners = new Set<() => void>()

function set(next: HiddenCompose) {
  if (
    next.hidden === state.hidden &&
    next.group === state.group &&
    next.feeds === state.feeds
  ) {
    return
  }
  state = next
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getHiddenCompose(): HiddenCompose {
  return state
}

/** The record, kept current. */
export function useHiddenCompose(): HiddenCompose {
  return useSyncExternalStore(subscribe, getHiddenCompose, getHiddenCompose)
}

/** Whether the open compose is Hidden (non-React). */
export function isHiddenCompose(): boolean {
  return state.hidden
}

/** Turn Hidden on (keeping any group already chosen) or off. */
export function setHidden(hidden: boolean) {
  set(hidden ? {...state, hidden: true} : OFF)
}

/** Choose the group a Hidden compose goes to. */
export function chooseHiddenGroup(group: string) {
  set({
    hidden: true,
    group,
    feeds: group === state.group ? state.feeds : NO_FEEDS,
  })
}

/**
 * Choose the community feeds the post goes to (v0.7.0); `[]` for none. The
 * write checks they're feeds in the chosen community.
 */
export function chooseHiddenFeeds(feeds: FeedRef[]) {
  set({...state, hidden: true, feeds: feeds.length ? feeds : NO_FEEDS})
}

/** A compose session starting or ending. */
export function resetHiddenCompose() {
  set(OFF)
}
