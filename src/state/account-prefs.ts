import type {Client} from '@atproto/lex'
import {type BskyPreferences, getPreferences} from '@bsky/sdk'
import {createRoot, createSignal} from 'solid-js'

import {DEFAULT_LOGGED_OUT_PREFERENCES} from '#/state/queries/preferences/const'

import {DISCOVER_FEED, isGuest, needAccount} from './guest'

/*
 * The account's Bluesky preferences (saved feeds, feed and thread view,
 * content filters, labelers, muted words, interests...). These belong to
 * the account and apply in every client, the shared code included.
 *
 * Changes show at once: `changeAccountPrefs` applies the local edit, then
 * runs the write. Writes go one at a time, in order. If one fails, the
 * preferences are read back from the server so the screen shows what's
 * really saved.
 */
const state = createRoot(() => {
  const [prefs, setPrefs] = createSignal<BskyPreferences>()
  const [error, setError] = createSignal<string>()
  return {prefs, setPrefs, error, setError}
})

/** The account's preferences; undefined until they load. Reactive. */
export const accountPrefs = state.prefs
/** The last load or write failure, for the screen to show. Reactive. */
export const accountPrefsError = state.error

let client: Client | undefined
let generation = 0
let chain: Promise<unknown> = Promise.resolve()
let pending = 0

async function read(c: Client, gen: number) {
  const p = await c.call(getPreferences)
  if (gen === generation) state.setPrefs(p)
  return p
}

/** Load the preferences for this session's account. */
export async function loadAccountPrefs(pdsClient: Client): Promise<BskyPreferences> {
  client = pdsClient
  const gen = ++generation
  state.setError(undefined)
  try {
    return await read(pdsClient, gen)
  } catch (e) {
    if (gen === generation) state.setError(message(e))
    throw e
  }
}

/** Read the preferences again from the account (nothing to read signed out). */
export function reloadAccountPrefs(): Promise<unknown> {
  return client ? loadAccountPrefs(client).catch(() => {}) : Promise.resolve()
}

/** Sign-out: forget the account's preferences. */
export function resetAccountPrefs() {
  generation++
  client = undefined
  state.setPrefs(undefined)
  state.setError(undefined)
}

/**
 * Signed out: the shared signed-out preferences, with Discover pinned as the
 * one feed. There's no account to write them to.
 */
export function setGuestAccountPrefs(): BskyPreferences {
  generation++
  client = undefined
  const p = {
    ...DEFAULT_LOGGED_OUT_PREFERENCES,
    savedFeeds: [{id: 'discover', type: 'feed', value: DISCOVER_FEED, pinned: true}],
    ...loadGuestPrefs(),
  } as unknown as BskyPreferences
  state.setPrefs(p)
  state.setError(undefined)
  return p
}

/* What a signed-out visitor changes is kept on this device: these parts only (moderation stays at the signed-out defaults). */
const GUEST_PREFS_KEY = 'horizon-solid:guest-prefs'
const GUEST_KEPT = ['savedFeeds', 'threadViewPrefs', 'feedViewPrefs', 'interests'] as const

function saveGuestPrefs(p: BskyPreferences) {
  try {
    const kept: Record<string, unknown> = {}
    for (const k of GUEST_KEPT) kept[k] = (p as unknown as Record<string, unknown>)[k]
    localStorage.setItem(GUEST_PREFS_KEY, JSON.stringify(kept))
  } catch {
    /* Storage blocked: the change lasts for this visit. */
  }
}

function loadGuestPrefs(): Record<string, unknown> {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_PREFS_KEY) ?? '{}') as Record<string, unknown>
    const kept: Record<string, unknown> = {}
    for (const k of GUEST_KEPT) if (raw[k] !== undefined) kept[k] = raw[k]
    return kept
  } catch {
    return {}
  }
}

/** Tests only. */
export function setAccountPrefsForTests(p: BskyPreferences | undefined, c?: Client) {
  generation++
  client = c
  state.setPrefs(p)
  state.setError(undefined)
}

function message(e: unknown) {
  return e instanceof Error ? e.message : String(e)
}

/**
 * Apply `local` to the shown preferences now, then run `write` against the
 * account. Resolves when the write is saved; rejects (after reading the
 * saved preferences back) if it isn't.
 */
export function changeAccountPrefs<T>(
  local: (p: BskyPreferences) => BskyPreferences,
  write: (pds: Client) => Promise<T>,
): Promise<T> {
  const c = client
  if (!c && isGuest()) {
    /* Signed out: kept on this device instead (pinned feeds, thread view and the like). */
    const before = state.prefs()
    if (before) {
      const next = local(before)
      state.setPrefs(next)
      saveGuestPrefs(next)
    }
    return Promise.resolve(undefined as T)
  }
  if (!c) {
    needAccount()
    return Promise.reject(new Error('Sign in to change this.'))
  }
  const gen = generation
  const before = state.prefs()
  if (before) state.setPrefs(local(before))
  state.setError(undefined)
  pending++
  const run = chain.then(() => write(c))
  chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run.then(
    (r) => {
      pending--
      return r
    },
    async (e) => {
      pending--
      if (gen === generation) {
        state.setError(`Couldn't save: ${message(e)}`)
        /* Show what's really saved; if even that fails, put back what was shown before. */
        try {
          await read(c, gen)
        } catch {
          if (before && gen === generation && pending === 0) state.setPrefs(before)
        }
      }
      throw e
    },
  )
}
