import {l} from '@atproto/lex'

import {servesFeature} from '#/horizon/routing/features'
import {isPrivateMember} from '#/horizon/routing/membership'

import {ampAllowed} from '../state/amp'
import {putMemberList, type Song, type SongKind} from '../state/music'
import type {Bridge} from './bridge'

/*
 * Someone's shared songs, from prism's music module (`music.share`): the
 * songs they ticked "plays for others", in their lists' order. Opening
 * their profile puts them in your Horizon Amp as their list, beside yours.
 * Only where your own prism serves sharing (and the music lists with it),
 * and you're a member; a block, a takedown or no shared songs all answer
 * with none.
 */
const sharedSong = l.object({list: l.string(), id: l.string(), url: l.string(), kind: l.string(), ref: l.string(), title: l.optional(l.string())})
const getSharedSongs = l.query(
  'app.nearhorizon.music.getSharedSongs',
  l.params({actor: l.string()}),
  l.jsonPayload({actor: l.string(), autoplay: l.boolean(), songs: l.array(sharedSong)}),
  ['NotEnrolled', 'InvalidRequest', 'MethodNotImplemented'],
)

const KINDS: ReadonlySet<string> = new Set<SongKind>(['youtube', 'soundcloud', 'vimeo', 'mixcloud', 'bandcamp', 'audio'])

/** Their songs as Amp songs (a kind this player doesn't know is left out). */
export function songsFromAnswer(did: string, body: unknown): Song[] {
  const songs = (body as {songs?: unknown} | undefined)?.songs
  if (!Array.isArray(songs)) return []
  const out: Song[] = []
  for (const s of songs as Array<Record<string, unknown>>) {
    if (!s || typeof s.url !== 'string' || typeof s.ref !== 'string' || typeof s.kind !== 'string' || !KINDS.has(s.kind)) continue
    if (!/^https?:\/\//i.test(s.url)) continue
    out.push({
      id: `${did}|${String(s.list)}|${String(s.id)}`,
      url: s.url,
      kind: s.kind as SongKind,
      ref: s.ref,
      ...(typeof s.title === 'string' && s.title ? {title: s.title} : {}),
      shared: false,
    })
  }
  return out
}

export const sharingServed = (viewer: string) => ampAllowed() && isPrivateMember(viewer) && servesFeature('music.share', viewer) && servesFeature('music.sync', viewer)

/* Asked at most once a minute per person. */
const askedAt = new Map<string, number>()

/** Put `who`'s shared songs in the player as their list (named after them). */
export async function loadSharedSongs(bridge: Bridge, who: {did: string; handle: string; displayName?: string}) {
  const viewer = bridge.clients.did
  if (!viewer || who.did === viewer || !sharingServed(viewer)) return
  const last = askedAt.get(who.did) ?? 0
  if (Date.now() - last < 60_000) return
  askedAt.set(who.did, Date.now())
  try {
    /* `call` gives the answer itself. */
    const res: unknown = await bridge.clients.prismClient.call(getSharedSongs as never, {actor: who.did} as never, {signal: AbortSignal.timeout(15_000), strictResponseProcessing: false, validateResponse: false} as never)
    const name = `${who.displayName?.trim() || `@${who.handle}`} songs`
    putMemberList({did: who.did, handle: who.handle}, name, songsFromAnswer(who.did, res))
  } catch {
    /* Not now: asked again next time (after the minute). */
    askedAt.delete(who.did)
  }
}
