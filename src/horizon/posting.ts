import {PRIVATE_POSTING} from '#/horizon/switches'

import type {Bridge} from './bridge'

/*
 * The light part of posting, for code that loads at startup (post cards).
 * The posting path itself (compose.ts and the core post()) loads on first use.
 */

/** Whether this account can post to kryphocron at all. */
export function canPostKryphocron(bridge: Bridge) {
  return PRIVATE_POSTING && !!bridge.source()
}

let loading: Promise<typeof import('./compose')> | undefined

/** The posting path, loaded once. Started early so opening the composer never waits. */
export function loadPosting() {
  loading ??= import('./compose')
  return loading
}
