import {type Client, l, XrpcResponseError} from '@atproto/lex'

import {servesFeatureForWrite, subscribePrismFeatures} from '#/horizon/routing/features'
import {isPrivateMember, subscribeMembership} from '#/horizon/routing/membership'

import {type SyncedMap, type SyncTransport, startSynced} from '../state/synced'

/*
 * prism's copy of a member's synced touches (`client.settings`):
 * `app.nearhorizon.settings.get` and `.put`. prism merges a put the same way
 * the client does (the later `updatedAt` wins, a tie keeps prism's), and
 * answers with the merged map. A `null` value deletes a setting; prism never
 * hands deleted ones back.
 */
export const SETTINGS_FEATURE = 'client.settings'

const answer = l.jsonPayload({settings: l.lexMap()})

const settingsGet = l.query('app.nearhorizon.settings.get', l.params(), answer, ['NotEnrolled'])
const settingsPut = l.procedure('app.nearhorizon.settings.put', l.params(), l.jsonPayload({settings: l.lexMap()}), answer, [
  'NotEnrolled',
  'InvalidRequest',
  'ValueTooLarge',
  'SettingsTooLarge',
])

/** prism's map as the client keeps it: anything that isn't a value with a time is left out. */
export function readSettingsAnswer(body: unknown): SyncedMap {
  const settings = (body as {settings?: unknown} | undefined)?.settings
  const out: SyncedMap = {}
  if (!settings || typeof settings !== 'object') return out
  for (const [key, e] of Object.entries(settings as Record<string, unknown>)) {
    const entry = e as {value?: unknown; updatedAt?: unknown} | null
    if (!entry || typeof entry.updatedAt !== 'string' || Number.isNaN(Date.parse(entry.updatedAt))) continue
    if (entry.value === undefined || entry.value === null) continue
    out[key] = {value: entry.value, updatedAt: entry.updatedAt}
  }
  return out
}

/*
 * A device clock running ahead would have prism refuse the whole put (more
 * than five minutes in the future); such a time goes up as now instead.
 */
export function sendableTimes(entries: SyncedMap, now = Date.now()): SyncedMap {
  const out: SyncedMap = {}
  for (const [key, e] of Object.entries(entries)) {
    out[key] = Date.parse(e.updatedAt) > now + 60_000 ? {value: e.value, updatedAt: new Date(now).toISOString()} : e
  }
  return out
}

const TIMEOUT = 15_000
/*
 * Settings are any JSON (the music player's place along the header is a
 * fraction), which the atproto data model's strict reading refuses (no
 * floats): read prism's answer as plain JSON, as prism keeps it.
 */
const LENIENT = {strictResponseProcessing: false, validateResponse: false}

/** Whether prism refused because the account isn't a member (no point asking again this run). */
const notEnrolled = (e: unknown) => e instanceof XrpcResponseError && (e as {error?: unknown}).error === 'NotEnrolled'

/* A refusal for not being a member: this device's copy carries on alone. */
function unlessMember(did: string, e: unknown): never {
  if (notEnrolled(e)) void startSynced(did)
  throw e
}

export function prismSettingsTransport(prism: Client): SyncTransport {
  return {
    async get(did) {
      try {
        const res = await prism.call(settingsGet as never, {} as never, {signal: AbortSignal.timeout(TIMEOUT), ...LENIENT} as never)
        /* `call` gives the answer itself (not wrapped in a body). */
        return readSettingsAnswer(res)
      } catch (e) {
        return unlessMember(did, e)
      }
    },
    async put(did, entries) {
      try {
        await prism.call(settingsPut as never, {settings: sendableTimes(entries)} as never, {signal: AbortSignal.timeout(TIMEOUT), ...LENIENT} as never)
      } catch (e) {
        unlessMember(did, e)
      }
    },
  }
}

/*
 * Starts syncing once the account is a member and prism lists the feature
 * (both can arrive after sign-in); until then the device copy stands alone.
 * Returns the stop function.
 */
export function startSettingsSync(did: string, prism: Client): () => void {
  let started = false
  const check = () => {
    if (started || !isPrivateMember(did) || !servesFeatureForWrite(SETTINGS_FEATURE, did)) return
    started = true
    void startSynced(did, prismSettingsTransport(prism))
  }
  const unsubs = [subscribeMembership(check), subscribePrismFeatures(check)]
  check()
  return () => {
    for (const u of unsubs) u()
  }
}
