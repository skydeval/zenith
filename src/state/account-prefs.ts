import type {Client} from '@atproto/lex'
import {type BskyPreferences, getPreferences} from '@bsky/sdk'
import {createRoot, createSignal} from 'solid-js'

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

/** Sign-out: forget the account's preferences. */
export function resetAccountPrefs() {
  generation++
  client = undefined
  state.setPrefs(undefined)
  state.setError(undefined)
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
  if (!c) return Promise.reject(new Error('Not signed in'))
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
