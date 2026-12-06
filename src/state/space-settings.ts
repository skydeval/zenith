import {createEffect, createRoot, createSignal} from 'solid-js'

import {pdsQuery} from '#/horizon/umbrae/pds'

/*
 * Settings records kept in two Umbrae spaces, whose members are the
 * moderation team set on Cairn-Mod: a member gets its record at sign-in;
 * anyone else gets nothing. What a record lists is what
 * the client may call for that feature (a role and its method, at the
 * service it names) and the words its buttons use.
 *
 * Kept per account on the device, so they apply from the first read after a
 * reload; the sign-in read then confirms, changes or clears them. Read again
 * every ten minutes.
 */
const OWNER = 'did:plc:svcmle2dy2rh3ruf4vkds6lm'
const SETTINGS_APP = 'did:web:prism.nearhorizon.app#umbrae_app'
export type SettingsKind = 'reveal' | 'moderation'
const SPACE_KEYS: Record<SettingsKind, string> = {reveal: '3n3zlhj34dk2u', moderation: '3n3zlhjjp522u'}
const KINDS = Object.keys(SPACE_KEYS) as SettingsKind[]
const uriOf = (kind: SettingsKind) => `at:space/${OWNER}/tools.umbrae.space/${SPACE_KEYS[kind]}/${OWNER}/app.nearhorizon.space.settings/self`

export type SpaceSettings = {
  service: string
  calls: Record<string, string>
  words: {action: string; undo: string; marker: string}
}
type All = Partial<Record<SettingsKind, SpaceSettings>>

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)

/** One record's value, or undefined when it isn't usable. */
function parse(value: unknown): SpaceSettings | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const v = value as {service?: unknown; calls?: unknown; words?: unknown}
  const service = str(v.service)
  if (!service || !Array.isArray(v.calls)) return undefined
  const calls: Record<string, string> = {}
  for (const c of v.calls as {role?: unknown; method?: unknown}[]) {
    const role = str(c?.role)
    const method = str(c?.method)
    if (role && method && /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+)+$/.test(method)) calls[role] = method
  }
  const w = (typeof v.words === 'object' && v.words !== null ? v.words : {}) as Record<string, unknown>
  const action = str(w.action)
  const undo = str(w.undo)
  const marker = str(w.marker)
  if (!action || !undo || !marker) return undefined
  return {service, calls, words: {action, undo, marker}}
}

const key = (did: string) => `zenith:space-settings:${did}`
function keptRaw(did: string): Partial<Record<SettingsKind, unknown>> {
  try {
    const raw = localStorage.getItem(key(did))
    return raw ? (JSON.parse(raw) as Partial<Record<SettingsKind, unknown>>) : {}
  } catch {
    return {}
  }
}
function kept(did: string): All {
  try {
    const o = keptRaw(did) as Record<string, unknown>
    const out: All = {}
    for (const k of KINDS) {
      const s = parse(o[k])
      if (s) out[k] = s
    }
    return out
  } catch {
    return {}
  }
}
/* Kept as the records' own values, read back through the same check. */
function keep(did: string, raw: Partial<Record<SettingsKind, unknown>>) {
  try {
    if (Object.keys(raw).length) localStorage.setItem(key(did), JSON.stringify(raw))
    else localStorage.removeItem(key(did))
  } catch {
    /* This visit only. */
  }
}

const state = createRoot(() => {
  const [all, setAll] = createSignal<All>({})
  return {all, setAll}
})

/* Resolved once the first read for the account has answered (or failed). */
let settle: () => void = () => {}
let settled: Promise<void> = new Promise((r) => (settle = r))

/** Wait (a few seconds at most) for the first settings read, when none are known yet. */
export function settingsReady(): Promise<void> {
  return Promise.race([settled, new Promise<void>((r) => setTimeout(r, 8000))])
}

/** The settings this account has for `kind`, or undefined (not a member, or not known yet). */
export const spaceSettings = (kind: SettingsKind): SpaceSettings | undefined => state.all()[kind]

type Clients = {did: string; pdsClient: Parameters<typeof pdsQuery>[0]}
let clients: (() => Clients | undefined) | undefined
let forDid: string | undefined
let waits = 0

let recheck: ReturnType<typeof setTimeout> | undefined

async function refresh(confirming = false): Promise<void> {
  const c = clients?.()
  if (!c?.did) {
    if (clients && waits++ < 120) setTimeout(() => void refresh(), 250)
    return
  }
  waits = 0
  const did = c.did
  if (forDid !== did) state.setAll(kept(did))
  forDid = did
  try {
    const answer = await pdsQuery<{records?: {$type?: string; uri?: string; value?: unknown}[]}>(
      c.pdsClient,
      'tools.umbrae.space.getRecords',
      {uris: KINDS.map(uriOf)},
      {proxy: SETTINGS_APP},
    )
    if (forDid !== did) return
    const next: All = {}
    const raw: Partial<Record<SettingsKind, unknown>> = {}
    for (const r of answer.records ?? []) {
      const kind = KINDS.find((k) => uriOf(k) === r.uri)
      const s = kind && r.value !== undefined ? parse(r.value) : undefined
      if (kind && s) {
        next[kind] = s
        raw[kind] = r.value
      }
    }
    /*
     * A record that was there and now isn't is dropped only when a second
     * read, two minutes on, agrees: a moment's "not found" keeps the last
     * good one (every read is still checked where it's served).
     */
    const prev = state.all()
    const gone = KINDS.filter((k) => prev[k] && !next[k])
    if (gone.length && !confirming && !recheck) {
      recheck = setTimeout(() => {
        recheck = undefined
        void refresh(true)
      }, 120_000)
      for (const k of gone) next[k] = prev[k]
      for (const k of gone) raw[k] = keptRaw(did)[k]
    }
    state.setAll(next)
    keep(did, raw)
  } catch {
    /* Kept as last known until a read answers. */
  } finally {
    if (forDid === did) settle()
  }
}

/** Read the settings for the signed-in account now and every ten minutes. */
export function startSpaceSettings(read: () => Clients | undefined): () => void {
  clients = read
  /* What's kept on the device applies the moment the account is known, before any read. */
  const stopKept = createRoot((dispose) => {
    createEffect(() => {
      const did = read()?.did
      if (did && did !== forDid) {
        forDid = did
        state.setAll(kept(did))
      }
    })
    return dispose
  })
  void refresh()
  const timer = setInterval(() => void refresh(), 600_000)
  return () => {
    stopKept()
    clearInterval(timer)
    if (recheck) clearTimeout(recheck)
    recheck = undefined
    clients = undefined
    forDid = undefined
    state.setAll({})
    settled = new Promise((r) => (settle = r))
  }
}
