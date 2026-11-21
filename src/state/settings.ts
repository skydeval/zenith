import {createEffect, createRoot} from 'solid-js'
import {createStore, reconcile, type SetStoreFunction} from 'solid-js/store'

import {type Appearance, DEFAULT_APPEARANCE} from '#/horizon/appearance/model'
import {DEFAULT_SOFTNESS, type SoftnessValues} from '#/horizon/backdrops/softness'
import {DEFAULT_PRIVATE_DEFAULTS, type PrivateDefaults} from '#/horizon/private/defaults/record'

/*
 * Zenith's own settings, kept apart from the shared while the
 * client is built. They live in this
 * site's storage, per account, and are never read from or written to
 * the shared synced records (appearance, posting defaults).
 *
 * Shapes and defaults are the shared, so the two can be joined again
 * later by syncing these values through the shared records.
 *
 * Bluesky account preferences (feeds, content filters, labelers, mutes)
 * are not here: they belong to the account, not to either client.
 */
export type AppSettings = {
  v: 1
  appearance: Appearance
  /** Device-only: backdrop softness in dim and dark. */
  softness: SoftnessValues
  grain: boolean
  southern: boolean
  /** Kryphocron posting defaults: "New posts start as" and the default audience. */
  postingDefaults: PrivateDefaults
}

export const DEFAULT_SETTINGS: AppSettings = {
  v: 1,
  appearance: DEFAULT_APPEARANCE,
  softness: DEFAULT_SOFTNESS,
  grain: false,
  southern: false,
  postingDefaults: DEFAULT_PRIVATE_DEFAULTS,
}

const key = (did: string) => `horizon-solid:settings:${did}`

function read(did: string): AppSettings {
  try {
    const raw = localStorage.getItem(key(did))
    if (!raw) return structuredClone(DEFAULT_SETTINGS)
    const parsed = JSON.parse(raw) as Partial<AppSettings>
    /* Missing fields take the defaults, so new settings never break old copies. */
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...parsed,
      appearance: {...DEFAULT_APPEARANCE, ...(parsed.appearance ?? {})},
      softness: {...DEFAULT_SOFTNESS, ...(parsed.softness ?? {})},
      postingDefaults: {...DEFAULT_PRIVATE_DEFAULTS, ...(parsed.postingDefaults ?? {})},
      v: 1,
    }
  } catch {
    return structuredClone(DEFAULT_SETTINGS)
  }
}

const state = createRoot(() => {
  const [settings, setSettings] = createStore<AppSettings>(structuredClone(DEFAULT_SETTINGS))
  let did: string | undefined
  createEffect(() => {
    const snapshot = JSON.stringify(settings)
    if (!did) return
    try {
      localStorage.setItem(key(did), snapshot)
    } catch {
      /* Storage full or blocked: the change holds for this visit only. */
    }
  })
  return {
    settings,
    setSettings,
    load(next: string) {
      did = undefined
      setSettings(reconcile(read(next)))
      did = next
    },
  }
})

/** The account's Settings. Reactive. */
export const settings = state.settings
export const setSettings: SetStoreFunction<AppSettings> = state.setSettings

/** Load an account's settings (call when it signs in). */
export const loadSettings = state.load
