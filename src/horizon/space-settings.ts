import {type Client} from '@atproto/lex'

import {ensureOnlyMe} from '#/horizon/umbrae/groups'
import {getSpaceRecord, putSpaceRecord} from '#/horizon/umbrae/protocol'

import {mergeSynced, type SyncedMap, type SyncTransport} from '../state/synced'

/*
 * Zenith's settings kept by the account itself: one record at `self` in the
 * account's only-me space, so they follow it to every device and every
 * server that reads it, with no copy held anywhere else.
 *
 * Each setting is an entry with its own change time, merged as the device
 * merges them (the newer change wins). A value is kept as JSON text: some
 * are fractions, which records can't hold as numbers.
 */
export const SETTINGS_COLLECTION = 'social.atzenith.settings'
const RKEY = 'self'

type Entry = {key: string; value: string; updatedAt: string}

/** A record's entries as the device keeps them; anything unreadable is left out. */
export function readSpaceSettings(record: unknown): SyncedMap {
  const entries = (record as {entries?: unknown} | undefined)?.entries
  const out: SyncedMap = {}
  if (!Array.isArray(entries)) return out
  for (const e of entries as Partial<Entry>[]) {
    if (!e || typeof e.key !== 'string' || typeof e.value !== 'string' || typeof e.updatedAt !== 'string') continue
    if (Number.isNaN(Date.parse(e.updatedAt))) continue
    try {
      const value: unknown = JSON.parse(e.value)
      if (value === null || value === undefined) continue
      /* The newest of a repeated key. */
      if (!out[e.key] || Date.parse(e.updatedAt) > Date.parse(out[e.key].updatedAt)) out[e.key] = {value, updatedAt: e.updatedAt}
    } catch {
      /* Not JSON: left out. */
    }
  }
  return out
}

/** The record for a map of settings, keys in order so the same map writes the same record. */
export function spaceSettingsRecord(map: SyncedMap, now = new Date()): Record<string, unknown> {
  return {
    $type: SETTINGS_COLLECTION,
    entries: Object.keys(map)
      .sort()
      .map((key): Entry => ({key, value: JSON.stringify(map[key].value), updatedAt: map[key].updatedAt})),
    updatedAt: now.toISOString(),
  }
}

/** Not there yet: no settings kept so far. */
function isNotFound(error: unknown): boolean {
  const e = error as {error?: unknown; status?: unknown} | undefined
  return e?.error === 'RecordNotFound' || e?.status === 404
}

export function spaceSettingsTransport(pds: Client): SyncTransport {
  const ref = async (did: string) => ({
    space: (await ensureOnlyMe(pds, did)).toString(),
    repo: did,
    collection: SETTINGS_COLLECTION,
    rkey: RKEY,
  })
  const read = async (did: string): Promise<SyncedMap> => {
    try {
      return readSpaceSettings((await getSpaceRecord(pds, await ref(did))).value)
    } catch (e) {
      if (isNotFound(e)) return {}
      throw e
    }
  }
  return {
    get: read,
    /* What's kept is read first, so a change from another device since isn't lost: the newer of each wins. */
    async put(did, entries) {
      const kept = await read(did)
      const {push} = mergeSynced(entries, kept)
      if (!Object.keys(push).length) return
      await putSpaceRecord(pds, {...(await ref(did)), record: spaceSettingsRecord({...kept, ...push})})
    },
  }
}

/**
 * Two places at once: the account's own space, and prism's copy for a member
 * whose account can't have a space everywhere yet. Read from both (the newer
 * of each wins), and each is handed what it was missing or had older, so
 * settings only prism kept move into the space. Written to both. Either
 * failing alone doesn't stop the other.
 */
export function bothTransports(space: SyncTransport, prism: SyncTransport): SyncTransport {
  return {
    async get(did) {
      const [a, b] = await Promise.allSettled([space.get(did), prism.get(did)])
      if (a.status === 'rejected' && b.status === 'rejected') throw a.reason
      const one = a.status === 'fulfilled' ? a.value : {}
      const two = b.status === 'fulfilled' ? b.value : {}
      const {apply, push} = mergeSynced(one, two)
      /* `apply`: newer at prism, so the space lacks it; `push`: newer in the space, so prism does. */
      if (a.status === 'fulfilled' && Object.keys(apply).length) void space.put(did, apply).catch(() => {})
      if (b.status === 'fulfilled' && Object.keys(push).length) void prism.put(did, push).catch(() => {})
      return {...one, ...apply, ...push}
    },
    async put(did, entries) {
      const [a, b] = await Promise.allSettled([space.put(did, entries), prism.put(did, entries)])
      if (a.status === 'rejected' && b.status === 'rejected') throw a.reason
    },
  }
}
