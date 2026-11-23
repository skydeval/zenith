import {loadScApi, type ScSound} from './soundcloud'

/*
 * A playlist link (YouTube, YouTube Music or SoundCloud) read as its songs,
 * so Horizon Amp can add the whole list at once. Nothing plays while it's
 * read: the site's player is loaded out of sight only to list the songs,
 * then removed.
 */
export type FoundSong = {url: string; kind: 'youtube' | 'soundcloud'; ref: string; title?: string}
export type FoundList = {name?: string; songs: FoundSong[]} | {error: string}

/** The most songs one playlist link adds. */
export const MAX_PLAYLIST_SONGS = 200
const READ_TIMEOUT = 20_000

/*
 * A YouTube playlist link: a `list` with no particular video
 * (youtube.com/playlist?list=…, music.youtube.com/playlist?list=…). A video
 * that happens to be playing from a list (watch?v=…&list=…) is that one
 * video, as you'd expect from sharing it.
 */
export function youTubePlaylistId(raw: string): string | undefined {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return undefined
  }
  const host = u.hostname.replace(/^(www\.|m\.)/, '')
  if (host !== 'youtube.com' && host !== 'music.youtube.com') return undefined
  const list = u.searchParams.get('list')
  if (!list || !/^[a-zA-Z0-9_-]+$/.test(list)) return undefined
  if (u.searchParams.get('v')) return undefined
  return list
}

/** A hidden frame for reading a list; removed when done. */
function hiddenFrame(src: string): HTMLIFrameElement {
  const f = document.createElement('iframe')
  f.src = src
  f.title = 'Reading a playlist'
  f.tabIndex = -1
  f.setAttribute('aria-hidden', 'true')
  f.allow = 'encrypted-media'
  Object.assign(f.style, {position: 'fixed', left: '-10000px', top: '0', width: '320px', height: '180px', border: '0', visibility: 'hidden'})
  document.body.appendChild(f)
  return f
}

async function oEmbedTitle(endpoint: string, url: string): Promise<string | undefined> {
  try {
    const r = await fetch(`${endpoint}?format=json&url=${encodeURIComponent(url)}`)
    if (!r.ok) return undefined
    return ((await r.json()) as {title?: string}).title || undefined
  } catch {
    return undefined
  }
}

export async function readYouTubePlaylist(list: string): Promise<FoundList> {
  const listUrl = `https://www.youtube.com/playlist?list=${list}`
  const name = oEmbedTitle('https://www.youtube.com/oembed', listUrl)
  let refused = false
  const ids = await new Promise<string[] | undefined>((resolve) => {
    const frame = hiddenFrame(`/iframe/youtube-list.html?list=${encodeURIComponent(list)}`)
    const done = (v: string[] | undefined) => {
      window.removeEventListener('message', onMessage)
      clearTimeout(timer)
      frame.remove()
      resolve(v)
    }
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.contentWindow) return
      const m = e.data as {hz?: string; ids?: unknown; error?: string}
      if (m?.hz !== 'yt-list') return
      if (m.error === 'not embeddable') refused = true
      done(Array.isArray(m.ids) ? m.ids.filter((x): x is string => typeof x === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(x)) : undefined)
    }
    window.addEventListener('message', onMessage)
    const timer = setTimeout(() => done(undefined), READ_TIMEOUT)
  })
  if (!ids?.length) {
    return {
      error: refused
        ? 'YouTube won’t let other players use that playlist: its videos’ owners (often record labels) don’t allow it.'
        : 'YouTube didn’t share that playlist. It may be private, or a mix made just for you.',
    }
  }
  return {
    name: await name,
    songs: ids.slice(0, MAX_PLAYLIST_SONGS).map((v) => ({url: `https://www.youtube.com/watch?v=${v}`, kind: 'youtube' as const, ref: v})),
  }
}

/** `ref`: the playlist's lasting address (api.soundcloud.com/playlists/…). */
export async function readSoundCloudPlaylist(ref: string, name?: string): Promise<FoundList> {
  const sounds = await new Promise<ScSound[] | undefined>((resolve) => {
    let frame: HTMLIFrameElement | undefined
    const timer = setTimeout(() => done(undefined), READ_TIMEOUT)
    function done(v: ScSound[] | undefined) {
      clearTimeout(timer)
      frame?.remove()
      resolve(v)
    }
    loadScApi().then(
      (SC) => {
        frame = hiddenFrame(`https://w.soundcloud.com/player/?url=${encodeURIComponent(ref)}&auto_play=false`)
        const w = SC.Widget(frame)
        w.bind(SC.Widget.Events.READY!, () => w.getSounds((s) => done(Array.isArray(s) ? s : undefined)))
      },
      () => done(undefined),
    )
  })
  if (!sounds?.length) return {error: 'SoundCloud didn’t share that playlist. It may be private.'}
  return {
    name,
    songs: sounds
      .filter((s) => typeof s?.id === 'number')
      .slice(0, MAX_PLAYLIST_SONGS)
      .map((s) => {
        const ref = `https://api.soundcloud.com/tracks/${s.id}`
        return {url: s.permalink_url || ref, kind: 'soundcloud' as const, ref, ...(s.title ? {title: s.title} : {})}
      }),
  }
}

/*
 * Titles for songs added without one, looked up a few at a time after
 * they're in the list (the list shows at once; names fill in).
 */
export async function fillTitles(songs: {id: string; kind: 'youtube' | 'soundcloud'; url: string; ref: string; title?: string}[], note: (id: string, title: string) => void) {
  const queue = songs.filter((s) => !s.title)
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      const t =
        s.kind === 'youtube'
          ? await oEmbedTitle('https://www.youtube.com/oembed', `https://www.youtube.com/watch?v=${s.ref}`)
          : await oEmbedTitle('https://soundcloud.com/oembed', s.url)
      if (t) note(s.id, t)
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
}
