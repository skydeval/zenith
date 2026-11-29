import {registerSynced} from './synced'
import {createEffect, createRoot} from 'solid-js'
import {createStore, reconcile, type SetStoreFunction} from 'solid-js/store'

import {type Appearance, DEFAULT_APPEARANCE} from '#/horizon/appearance/model'
import {DEFAULT_SOFTNESS, type SoftnessValues} from '#/horizon/backdrops/softness'
import {DEFAULT_PRIVATE_DEFAULTS, type PrivateDefaults} from '#/horizon/private/defaults/record'

/*
 * Zenith's own settings, kept apart from the account's synced records
 * while the client is built. They live in this
 * site's storage, per account, and are never read from or written to
 * the synced records (appearance, posting defaults).
 *
 * Shapes and defaults match the core ones, so the two can be joined again
 * later by syncing these values through those records.
 *
 * Bluesky account preferences (feeds, content filters, labelers, mutes)
 * are not here: they belong to the account.
 */
export type AppSettings = {
  v: 2
  appearance: Appearance
  /** Device-only: backdrop softness in dim and dark. */
  softness: SoftnessValues
  grain: boolean
  southern: boolean
  /** Buttons, tabs, badges and the player take the preset backdrop's own colours. */
  matchBackdrop: boolean
  /** Kryphocron posting defaults: "New posts start as" and the default audience. */
  postingDefaults: PrivateDefaults
  /** Language preferences: codes are BCP-47 without region; post languages are comma-joined. */
  languages: LanguageSettings
  requireAltText: boolean
  largeAltBadge: boolean
  /** Per external media source: show the player, or just a link. */
  externalEmbeds: Partial<Record<string, 'show' | 'hide'>>
  disableAutoplay: boolean
  /** A video you're watching pops out into the floating player when scrolled away, instead of stopping. */
  popOutOnScroll: boolean
  subtitlesEnabled: boolean
  /** "Use Bluesky's moderation" turned off (only takes effect for adults). */
  bskyModerationOff: boolean
  /** Posts hidden with "Hide post for me", kept on this device. */
  hiddenPosts: string[]
  /** The Home welcome card was dismissed. */
  welcomeDismissed: boolean
  /** "Cover ||spoilers|| from other apps": a post's ||text|| written in another app is drawn as a spoiler. */
  otherAppSpoilers: boolean
  /** "Enable trending topics", turned off. */
  trendingDisabled: boolean
  /** How each labeler's labels look on posts, by the labeler's DID: a colour and a look. */
  labelStyles: Record<string, LabelStyle>
  /** Accessibility: keep motion down always, or follow the system's setting. */
  reduceMotion: 'system' | 'on'
  /** Accessibility: underline every link, not only links in running text. */
  underlineLinks: boolean
  /** Accessibility: stronger borders, dividers and secondary text (also on with the system's "more contrast"). */
  increaseContrast: boolean
  /** Accessibility: text larger than Appearance's sizes, on top of them. */
  textScale: 'default' | 'large' | 'largest'
  /** Accessibility: single-key shortcuts (n for a new post, / for search). */
  shortcuts: boolean
  /** Accessibility: a long song title scrolls by in the player (otherwise it's cut off with …). */
  scrollSongTitle: boolean
}

export type LabelLook = 'outline' | 'soft' | 'solid'
export type LabelStyle = {color: string; look: LabelLook}

export type LanguageSettings = {
  /** The language posts are translated into. */
  primaryLanguage: string
  /** The languages you read; feeds are asked for these. Empty means all. */
  contentLanguages: string[]
  /** The language(s) you're posting in now. */
  postLanguage: string
  postLanguageHistory: string[]
  appLanguage: string
}

/** The device's languages as two-letter codes. */
export function deviceLanguageCodes(): string[] {
  const list = typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : []
  const out: string[] = []
  for (const tag of list) {
    const code = tag?.split('-')[0]?.toLowerCase()
    if (code && !out.includes(code)) out.push(code)
  }
  return out
}

function defaultLanguages(): LanguageSettings {
  const codes = deviceLanguageCodes()
  return {
    primaryLanguage: codes[0] || 'en',
    contentLanguages: codes,
    postLanguage: codes[0] || 'en',
    postLanguageHistory: [...new Set([...codes, 'en', 'ja', 'pt', 'de'])].slice(0, 6),
    appLanguage: 'en',
  }
}

function prefersReducedMotion() {
  try {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export const DEFAULT_SETTINGS: AppSettings = {
  v: 2,
  appearance: DEFAULT_APPEARANCE,
  softness: DEFAULT_SOFTNESS,
  grain: false,
  southern: false,
  matchBackdrop: true,
  postingDefaults: DEFAULT_PRIVATE_DEFAULTS,
  languages: defaultLanguages(),
  requireAltText: false,
  largeAltBadge: false,
  externalEmbeds: {},
  disableAutoplay: prefersReducedMotion(),
  popOutOnScroll: true,
  subtitlesEnabled: true,
  bskyModerationOff: false,
  hiddenPosts: [],
  welcomeDismissed: false,
  trendingDisabled: false,
  otherAppSpoilers: true,
  labelStyles: {},
  reduceMotion: 'system',
  underlineLinks: false,
  increaseContrast: false,
  textScale: 'default',
  shortcuts: true,
  scrollSongTitle: true,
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
      languages: {...DEFAULT_SETTINGS.languages, ...(parsed.languages ?? {})},
      externalEmbeds: {...(parsed.externalEmbeds ?? {})},
      labelStyles: {...(parsed.labelStyles ?? {})},
      /*
       * v2: popping out videos on scroll became the default. Every copy saved
       * before it holds `false` (the old default, saved with everything
       * else), so it's turned on once; changed afterwards, it stays as set.
       */
      ...(Number(parsed.v ?? 0) < 2 ? {popOutOnScroll: true} : {}),
      v: 2,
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

/** The account's settings. Reactive. */
export const settings = state.settings
export const setSettings: SetStoreFunction<AppSettings> = state.setSettings

/** Load an account's settings (call when it signs in). */
export const loadSettings = state.load

/* Label colours follow a Horizon member between devices (state/synced.ts). */
registerSynced('labelStyles', {
  read: () => JSON.parse(JSON.stringify(state.settings.labelStyles)) as unknown,
  apply: (v) => v && typeof v === 'object' && state.setSettings('labelStyles', reconcile(v as Record<string, LabelStyle>)),
})
