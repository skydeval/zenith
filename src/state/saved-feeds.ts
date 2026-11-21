import {createResource, createRoot, type Resource} from 'solid-js'

import type {Api} from '../api'
import type {SavedFeed} from '../types'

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

function readSaved(prefs: Array<{$type: string; [k: string]: unknown}>): SavedFeed[] {
  const v2 = prefs.find((p) => p.$type === 'app.bsky.actor.defs#savedFeedsPrefV2')
  const items = (v2?.items as SavedFeed[] | undefined) ?? []
  return items.filter((i) => i && (i.type === 'feed' || i.type === 'list' || i.type === 'timeline'))
}

/*
 * The saved and pinned feeds from the account's preferences, with names
 * resolved. Following always comes first if the preferences don't list it.
 * Feeds that fail to resolve are dropped, not shown as broken tabs.
 */
async function resolve(api: Api): Promise<ResolvedFeed[]> {
  const {preferences} = await api.preferences()
  const saved = readSaved(preferences)

  const generatorUris = saved.filter((s) => s.type === 'feed').map((s) => s.value)
  const generators = new Map<string, {name: string; avatar?: string; detail?: string}>()
  for (let i = 0; i < generatorUris.length; i += 100) {
    try {
      const {feeds} = await api.feedGenerators(generatorUris.slice(i, i + 100))
      for (const f of feeds) generators.set(f.uri, {name: f.displayName, avatar: f.avatar, detail: `by @${f.creator.handle}`})
    } catch {
      /* Leave these unresolved; they drop out below. */
    }
  }

  const lists = new Map<string, {name: string; avatar?: string; detail?: string}>()
  await Promise.all(
    saved
      .filter((s) => s.type === 'list')
      .map(async (s) => {
        try {
          const {list} = await api.list(s.value)
          lists.set(s.value, {name: list.name, avatar: list.avatar, detail: list.description || `List by @${list.creator.handle}`})
        } catch {
          /* Deleted or unreachable list. */
        }
      }),
  )

  const out: ResolvedFeed[] = []
  for (const s of saved) {
    if (s.type === 'timeline') {
      out.push({...FOLLOWING, id: s.id, pinned: s.pinned})
      continue
    }
    const meta = s.type === 'feed' ? generators.get(s.value) : lists.get(s.value)
    if (!meta) continue
    out.push({id: s.id, type: s.type, uri: s.value, pinned: s.pinned, path: feedPath(s.type, s.value), ...meta})
  }
  if (!out.some((f) => f.type === 'timeline')) out.unshift(FOLLOWING)
  return out
}

type Saved = (() => ResolvedFeed[]) & {loading: boolean; error: unknown}

let cached: Saved | undefined

/** Always has at least Following, so tabs render before preferences arrive. */
export function savedFeeds(api: Api): Saved {
  if (!cached) {
    const res: Resource<ResolvedFeed[] | undefined> = createRoot(() => createResource(() => resolve(api))[0])
    /* Reading an errored resource throws, so check the error first. */
    const read = (() => (res.error ? [FOLLOWING] : (res() ?? [FOLLOWING]))) as Saved
    Object.defineProperties(read, {
      loading: {get: () => res.loading},
      error: {get: () => res.error},
    })
    cached = read
  }
  return cached
}
