import {addSavedFeeds, overwriteSavedFeeds} from '@bsky/sdk'
import {createEffect, createMemo, createRoot, createSignal, untrack} from 'solid-js'

import type {Api} from '../api'
import type {SavedFeed} from '../types'
import {accountPrefs, accountPrefsError, changeAccountPrefs, reloadAccountPrefs} from './account-prefs'
import {isGuest} from './guest'

export type ResolvedFeed = {
  id: string
  type: SavedFeed['type']
  uri: string
  pinned: boolean
  name: string
  avatar?: string
  /** The list's own description, or the feed creator's handle. */
  detail?: string
  path: string
}

const FOLLOWING: ResolvedFeed = {
  id: 'following',
  type: 'timeline',
  uri: 'following',
  pinned: true,
  name: 'Following',
  path: '/',
  detail: 'Posts from people you follow',
}

const AT = /^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/

export function feedPath(type: 'feed' | 'list', uri: string) {
  const m = AT.exec(uri)
  if (!m) return '/'
  return `/${type}/${encodeURIComponent(m[1]!)}/${encodeURIComponent(m[3]!)}`
}

export function generatorUri(did: string, rkey: string) {
  return `at://${did}/app.bsky.feed.generator/${rkey}`
}
export function listUri(did: string, rkey: string) {
  return `at://${did}/app.bsky.graph.list/${rkey}`
}

type Meta = {name: string; avatar?: string; detail?: string}

/** Names and pictures for these feeds and lists. Ones that fail to resolve are left out. */
async function resolveMeta(api: Api, saved: SavedFeed[]): Promise<Map<string, Meta>> {
  const meta = new Map<string, Meta>()
  const generatorUris = saved.filter((s) => s.type === 'feed').map((s) => s.value)
  for (let i = 0; i < generatorUris.length; i += 100) {
    try {
      const {feeds} = await api.feedGenerators(generatorUris.slice(i, i + 100))
      for (const f of feeds) meta.set(f.uri, {name: f.displayName, avatar: f.avatar, detail: `by @${f.creator.handle}`})
    } catch {
      /* Leave these unresolved; they drop out. */
    }
  }
  await Promise.all(
    saved
      .filter((s) => s.type === 'list')
      .map(async (s) => {
        try {
          const {list} = await api.list(s.value)
          meta.set(s.value, {name: list.name, avatar: list.avatar, detail: list.description || `List by @${list.creator.handle}`})
        } catch {
          /* Deleted or unreachable list. */
        }
      }),
  )
  return meta
}

/** The account's saved feeds in order, with names; Following always present unless signed out (`guest`). */
export function combineSaved(saved: SavedFeed[], meta: Map<string, Meta>, guest = false): ResolvedFeed[] {
  const out: ResolvedFeed[] = []
  for (const s of saved) {
    if (s.type === 'timeline') {
      out.push({...FOLLOWING, id: s.id, pinned: s.pinned})
      continue
    }
    if (s.type !== 'feed' && s.type !== 'list') continue
    const m = meta.get(s.value)
    if (!m) continue
    out.push({id: s.id, type: s.type, uri: s.value, pinned: s.pinned, path: feedPath(s.type, s.value), ...m})
  }
  if (!guest && !out.some((f) => f.type === 'timeline')) out.unshift(FOLLOWING)
  return out
}

type Saved = (() => ResolvedFeed[]) & {loading: boolean; error: unknown}

let cached: Saved | undefined

/*
 * The saved and pinned feeds, following the account's preferences as they
 * change (pin, reorder, remove show at once). Names are looked up only for
 * feeds not seen before. Always has at least Following, so tabs render
 * before preferences arrive.
 */
export function savedFeeds(api: Api): Saved {
  if (!cached) {
    cached = createRoot(() => {
      const saved = createMemo(() => (accountPrefs()?.savedFeeds ?? []) as SavedFeed[])
      const [meta, setMeta] = createSignal(new Map<string, Meta>(), {equals: false})
      const [loading, setLoading] = createSignal(true)
      /* Asked for once each; a feed that doesn't resolve isn't asked for again. */
      const tried = new Set<string>()
      createEffect(() => {
        const prefs = accountPrefs()
        if (!prefs) return
        const missing = saved().filter((s) => (s.type === 'feed' || s.type === 'list') && !tried.has(s.value))
        for (const s of missing) tried.add(s.value)
        if (!missing.length) {
          setLoading(false)
          return
        }
        setLoading(true)
        void resolveMeta(api, missing).then((found) => {
          const next = untrack(meta)
          for (const [k, v] of found) next.set(k, v)
          setMeta(next)
          setLoading(false)
        })
      })
      const read = (() => combineSaved(saved(), meta(), isGuest())) as Saved
      Object.defineProperties(read, {
        loading: {get: () => !accountPrefs() || loading()},
        error: {get: () => accountPrefsError()},
      })
      return read
    })
  }
  return cached
}

/** The account's saved feeds as stored, in order. */
export const rawSavedFeeds = () => (accountPrefs()?.savedFeeds ?? []) as SavedFeed[]

/** Save a new order or set of saved feeds: shown at once, written to the account behind. */
export function writeSavedFeeds(next: SavedFeed[]): Promise<unknown> {
  return changeAccountPrefs(
    (p) => ({...p, savedFeeds: next as never}),
    (pds) => pds.call(overwriteSavedFeeds, next as never),
  )
}

let localIds = 0
/**
 * Add a feed or list to the saved feeds (pinned or not): shown at once, then
 * written, and the preferences read back for the id the server gave it.
 * Signed out, it's kept on this device.
 */
export function addSavedFeed(type: 'feed' | 'list', uri: string, pinned: boolean): Promise<unknown> {
  return changeAccountPrefs(
    (p) => ({...p, savedFeeds: [...p.savedFeeds, {id: `local-${Date.now()}-${++localIds}`, type, value: uri, pinned}] as never}),
    (pds) => pds.call(addSavedFeeds, [{type, value: uri as never, pinned}]),
  ).then(() => reloadAccountPrefs())
}
