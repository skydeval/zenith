import {loadScApi, type ScSound} from './soundcloud'

/*
 * A playlist link (YouTube, YouTube Music or SoundCloud) read as its songs,
 * so Horizon Amp can add the whole list at once. Nothing plays while it's
 * read: the site's player is loaded out of sight only to list the songs,
 * then removed.
 */
export type FoundSong = {url: string; kind: 'youtube' | 'soundcloud' | 'audio'; ref: string; title?: string}
export type FoundList = {name?: string; songs: FoundSong[]} | {error: string}

/** The most songs one playlist link adds. */
export const MAX_PLAYLIST_SONGS = 200
/* Long enough for a big list to arrive in pieces (the reader gives up at 20s itself). */
const READ_TIMEOUT = 30_000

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
  /*
   * A video in a playlist (watch?v=…&list=…, as YouTube's Share gives it
   * from a playlist) adds the whole playlist. Not a mix YouTube made (RD…),
   * or your Liked videos and Watch later (LL, WL): those are yours alone
   * and can't be read, so that link is the one video.
   */
  if (u.searchParams.get('v') && /^(RD|LL$|WL$|UL)/.test(list)) return undefined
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
export async function fillTitles(songs: {id: string; kind: string; url: string; ref: string; title?: string}[], note: (id: string, title: string) => void) {
  const queue = songs.filter((s) => !s.title && (s.kind === 'youtube' || s.kind === 'soundcloud'))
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

/*
 * An Internet Archive item's audio, as a list: one song per track, MP3s
 * where the item has them (else Ogg), in the item's own order, named by
 * their track titles.
 */
export async function readArchiveItem(id: string): Promise<FoundList> {
  try {
    const r = await fetch(`https://archive.org/metadata/${encodeURIComponent(id)}`)
    if (!r.ok) throw new Error(String(r.status))
    const j = (await r.json()) as {metadata?: {title?: string}; files?: {name: string; format?: string; title?: string; track?: string}[]}
    const files = j.files ?? []
    const pick = (fmt: RegExp) => files.filter((f) => fmt.test(f.format ?? ''))
    const tracks = [pick(/^VBR MP3$/), pick(/MP3/), pick(/Ogg Vorbis/)].find((l) => l.length) ?? []
    if (!tracks.length) return {error: 'That Internet Archive item has no audio to play.'}
    const num = (t?: string) => parseInt(t ?? '', 10)
    tracks.sort((a, b) => (num(a.track) || 0) - (num(b.track) || 0) || a.name.localeCompare(b.name))
    return {
      name: j.metadata?.title,
      songs: tracks.slice(0, MAX_PLAYLIST_SONGS).map((f) => {
        const url = `https://archive.org/download/${encodeURIComponent(id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`
        return {url, kind: 'audio' as const, ref: url, title: f.title || f.name.replace(/\.[a-z0-9]+$/i, '')}
      }),
    }
  } catch {
    return {error: 'The Internet Archive didn’t answer about that item. Check the link, or try again.'}
  }
}
