import {createSignal} from 'solid-js'

import type {Song} from './music'

/*
 * Each video's own shape (its width over its height), so Horizon Amp's
 * window plays a YouTube Short tall and a 4:3 clip as 4:3, instead of
 * everything in a wide box. Looked up once per video and remembered on
 * this device, so a song played again opens in its shape at once.
 *
 * YouTube's oEmbed answers with the video's true size when it's asked
 * about the video's Shorts-style link (/shorts/<id>), wide videos
 * included; asked about the watch link, it always says 16:9.
 */
const KEY = 'horizon-solid:music-shapes'
const MAX_KEPT = 500

type Shapes = Record<string, number>
const load = (): Shapes => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Shapes) : {}
  } catch {
    return {}
  }
}
const [shapes, setShapes] = createSignal<Shapes>(load())
const asked = new Set<string>()

const keyOf = (s: Pick<Song, 'kind' | 'ref'>) => `${s.kind}:${s.ref}`
const sane = (r: number) => Number.isFinite(r) && r > 0.2 && r < 5

/** The song's shape, if known; a Shorts link is tall before it's even looked up. */
export function songShape(s: Pick<Song, 'kind' | 'ref' | 'url'> | undefined): number | undefined {
  if (!s) return undefined
  const known = shapes()[keyOf(s)]
  if (known) return known
  if (s.kind === 'youtube' && /\/shorts\//.test(s.url)) return 9 / 16
  return undefined
}

export function noteShape(s: Pick<Song, 'kind' | 'ref'>, w: number, h: number) {
  const r = Math.round((w / h) * 1000) / 1000
  if (!sane(r)) return
  const k = keyOf(s)
  if (shapes()[k] === r) return
  const next = {...shapes(), [k]: r}
  const keys = Object.keys(next)
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_KEPT))) delete next[old]
  setShapes(next)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {}
}

/** Looks the song's shape up (once); YouTube and Vimeo say. The rest keep their player's own shape. */
export function lookUpShape(s: Pick<Song, 'kind' | 'ref' | 'url'> | undefined) {
  if (!s || (s.kind !== 'youtube' && s.kind !== 'vimeo')) return
  const k = keyOf(s)
  if (asked.has(k) || shapes()[k]) return
  asked.add(k)
  const [vid] = s.ref.split('?h=')
  const url =
    s.kind === 'youtube'
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/shorts/${s.ref}`)}`
      : `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(s.ref.includes('?h=') ? `https://vimeo.com/${vid}/${s.ref.split('?h=')[1]}` : `https://vimeo.com/${vid}`)}`
  fetch(url)
    .then((r) => (r.ok ? (r.json() as Promise<{width?: number; height?: number}>) : undefined))
    .then((j) => j?.width && j.height && noteShape(s, j.width, j.height))
    .catch(() => asked.delete(k))
}
