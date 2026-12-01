import {type Client} from '@atproto/lex'

import {ensureOnlyMe} from '#/horizon/umbrae/groups'
import {getSpaceRecord, listSpaceRecords, putSpaceRecord} from '#/horizon/umbrae/protocol'

import type {ListValue} from '../state/music'

/*
 * Your lists kept by the account itself: one record per list in
 * the account's only-me space, keyed by the list's id. A removed list stays
 * as a record saying so, with its time, so a device that still has it
 * doesn't bring it back. The list itself is kept as JSON text.
 */
export const MUSIC_LIST_COLLECTION = 'social.atzenith.musicList'

export type ListEntry = {value: ListValue; updatedAt: string}
export type Lists = Record<string, ListEntry>

/** Where lists are kept: read them all, or write some. */
export type ListsTransport = {
  get(): Promise<Lists>
  put(lists: Lists): Promise<void>
}

const RKEY = /^[A-Za-z0-9._:~-]{1,512}$/

/** A record as this device keeps a list; undefined when it can't be read. */
export function readListRecord(value: unknown): ListEntry | undefined {
  const r = value as {list?: unknown; removed?: unknown; updatedAt?: unknown} | undefined
  if (!r || typeof r.updatedAt !== 'string' || Number.isNaN(Date.parse(r.updatedAt))) return undefined
  if (r.removed === true) return {value: null, updatedAt: r.updatedAt}
  if (typeof r.list !== 'string') return undefined
  try {
    const v = JSON.parse(r.list) as {name?: unknown; songs?: unknown}
    if (!v || typeof v.name !== 'string' || !Array.isArray(v.songs)) return undefined
    return {value: {name: v.name, songs: v.songs as NonNullable<ListValue>['songs']}, updatedAt: r.updatedAt}
  } catch {
    return undefined
  }
}

/** The record for a list (or for its removal). */
export function listRecord(entry: ListEntry): Record<string, unknown> {
  return entry.value
    ? {$type: MUSIC_LIST_COLLECTION, list: JSON.stringify(entry.value), updatedAt: entry.updatedAt}
    : {$type: MUSIC_LIST_COLLECTION, removed: true, updatedAt: entry.updatedAt}
}

/** The newer of two copies of a list; the first on a tie. */
export function newer(a: ListEntry | undefined, b: ListEntry | undefined): ListEntry | undefined {
  if (!a) return b
  if (!b) return a
  return Date.parse(b.updatedAt) > Date.parse(a.updatedAt) ? b : a
}

export function spaceListsTransport(pds: Client): ListsTransport {
  const where = async () => {
    const did = pds.assertDid
    return {did, space: (await ensureOnlyMe(pds, did)).toString()}
  }
  const get = async (): Promise<Lists> => {
    const {did, space} = await where()
    const out: Lists = {}
    let cursor: string | undefined
    for (let page = 0; page < 20; page++) {
      const answer = await listSpaceRecords(pds, {space, repo: did, collection: MUSIC_LIST_COLLECTION, limit: 100, cursor})
      for (const record of answer.records) {
        const listId = record.uri.split('/').pop() ?? ''
        const entry = readListRecord(record.value)
        if (listId && entry) out[listId] = newer(out[listId], entry)!
      }
      cursor = answer.cursor
      if (!cursor) break
    }
    return out
  }
  return {
    get,
    /* Each list only where it's newer than what's kept, so another device's later change stays. */
    async put(lists) {
      const ids = Object.keys(lists).filter((listId) => RKEY.test(listId))
      if (!ids.length) return
      const {did, space} = await where()
      for (const listId of ids) {
        const ref = {space, repo: did, collection: MUSIC_LIST_COLLECTION, rkey: listId}
        let kept: ListEntry | undefined
        try {
          kept = readListRecord((await getSpaceRecord(pds, ref)).value)
        } catch {
          /* None kept yet. */
        }
        if (kept && newer(kept, lists[listId]) === kept) continue
        await putSpaceRecord(pds, {...ref, record: listRecord(lists[listId])})
      }
    },
  }
}

/**
 * The account's space and prism's copy at once. Reading takes the newer of
 * each list, and hands each side what it was missing or had older, so lists
 * kept only by prism move into the space without anything changing them.
 * Written to both. Either failing alone doesn't stop the other.
 */
export function bothListsTransports(space: ListsTransport, prism: ListsTransport): ListsTransport {
  return {
    async get() {
      const [a, b] = await Promise.allSettled([space.get(), prism.get()])
      if (a.status === 'rejected' && b.status === 'rejected') throw a.reason
      const one = a.status === 'fulfilled' ? a.value : undefined
      const two = b.status === 'fulfilled' ? b.value : undefined
      const merged: Lists = {}
      const toSpace: Lists = {}
      const toPrism: Lists = {}
      for (const listId of new Set([...Object.keys(one ?? {}), ...Object.keys(two ?? {})])) {
        const s = one?.[listId]
        const p = two?.[listId]
        const best = newer(s, p)!
        merged[listId] = best
        if (one && best !== s && (!s || Date.parse(best.updatedAt) > Date.parse(s.updatedAt))) toSpace[listId] = best
        if (two && best !== p && (!p || Date.parse(best.updatedAt) > Date.parse(p.updatedAt))) toPrism[listId] = best
      }
      if (Object.keys(toSpace).length) void space.put(toSpace).catch(() => {})
      if (Object.keys(toPrism).length) void prism.put(toPrism).catch(() => {})
      return merged
    },
    async put(lists) {
      const [a, b] = await Promise.allSettled([space.put(lists), prism.put(lists)])
      if (a.status === 'rejected' && b.status === 'rejected') throw a.reason
    },
  }
}
