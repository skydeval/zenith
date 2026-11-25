import {createRoot, createSignal} from 'solid-js'
import {createStore, produce} from 'solid-js/store'

import {fillTitles, type FoundList, MAX_PLAYLIST_SONGS, readArchiveItem, readSoundCloudPlaylist, readYouTubePlaylist, youTubePlaylistId} from './music-playlists'

/*
 * The music player's lists and what's playing. For now everything lives
 * in memory (it starts fresh on every reload) while the player takes
 * shape; keeping lists in browser storage, and sharing ticked songs
 * through prism, come after.
 *
 * Lists are kept side by side, each with its owner: your own, and later
 * other Horizon members' (a friend's list loaded to listen to never
 * replaces yours). A song is a link to where it streams (YouTube, YouTube
 * Music or SoundCloud); `shared` is the tick for "plays for others too"
 * (your profile songs), stored but not used yet. Syncing lists and sharing
 * songs are prism modules an operator turns on (`music.sync`,
 * `music.share`); without them, lists are yours alone, on this device.
 */
export type SongKind = 'youtube' | 'soundcloud' | 'vimeo' | 'mixcloud' | 'bandcamp' | 'audio'
export type Song = {id: string; url: string; kind: SongKind; ref: string; title?: string; shared: boolean}
export type ListOwner = {kind: 'me'} | {kind: 'member'; did: string; handle: string}
export type Playlist = {id: string; name: string; owner: ListOwner; songs: Song[]}
export type Repeat = 'off' | 'all' | 'one'
export type PlayStatus = 'idle' | 'loading' | 'playing' | 'paused'

/** What actually plays the current song (the player window registers it). */
export type Engine = {play: () => void; pause: () => void; restart: () => void; volume: (v: number) => void}

let nextId = 0
const id = (p: string) => `${p}-${Date.now().toString(36)}-${(nextId++).toString(36)}`

/*
 * Players Horizon Amp can't drive: it shows them, and you press their own
 * play (Bandcamp's player takes no commands and says nothing back, so next
 * and repeat can't follow it).
 */
export const uncontrolled = (k: SongKind) => k === 'bandcamp'

const AUDIO_FILE = /\.(mp3|ogg|oga|opus|m4a|aac|wav|flac|weba)$/i

/** An Internet Archive item (its audio files become a list of songs). */
export function archiveItemId(raw: string): string | undefined {
  try {
    const u = new URL(raw.trim())
    if (u.hostname.replace(/^www\./, '') !== 'archive.org') return undefined
    const m = /^\/(?:details|embed)\/([^/?#]+)\/?$/.exec(u.pathname)
    return m ? decodeURIComponent(m[1]!) : undefined
  } catch {
    return undefined
  }
}

/*
 * Bandcamp's embed code (or the address inside it): its player needs the
 * track's or album's number, which only the embed code carries.
 */
function bandcampFromEmbed(raw: string): Omit<Song, 'id' | 'shared'> | undefined {
  const m = /bandcamp\.com\/EmbeddedPlayer\/([^"'\s<>]*)/i.exec(raw)
  if (!m) return undefined
  const item = /(?:^|\/)((?:track|album)=\d+)/.exec(m[1]!)?.[1]
  if (!item) return undefined
  const link = /<a\s+href="([^"]+)"[^>]*>([^<]*)<\/a>/i.exec(raw)
  return {url: link?.[1] ?? `https://bandcamp.com/EmbeddedPlayer/${item}`, kind: 'bandcamp', ref: item, ...(link?.[2]?.trim() ? {title: link[2].trim()} : {})}
}

/** A link to a song this player can play, or a reason it can't. */
export function songFromUrl(raw: string): Omit<Song, 'id' | 'shared'> | {error: string} {
  const bc = bandcampFromEmbed(raw)
  if (bc) return bc
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return {error: 'That doesn’t look like a link.'}
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return {error: 'That doesn’t look like a link.'}
  const host = u.hostname.replace(/^(www\.|m\.)/, '')
  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    let v: string | null = null
    if (host === 'youtu.be') v = u.pathname.slice(1).split('/')[0] || null
    else if (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/embed/') || u.pathname.startsWith('/live/')) v = u.pathname.split('/')[2] || null
    else v = u.searchParams.get('v')
    if (!v || !/^[a-zA-Z0-9_-]{11}$/.test(v)) return {error: 'That YouTube link doesn’t point at a video.'}
    return {url: u.href, kind: 'youtube', ref: v}
  }
  if (host === 'soundcloud.com' || host === 'on.soundcloud.com' || host === 'api.soundcloud.com') {
    const path = decodeURIComponent(u.pathname)
    /*
     * A song shared from one of SoundCloud's own mixes ("personalized
     * tracks", stations) names the mix, which is yours alone; the number at
     * its end is the track.
     */
    const inMix = /::[^/]*:(\d+)\/?$/.exec(path)
    if (inMix) return {url: u.href, kind: 'soundcloud', ref: `https://api.soundcloud.com/tracks/${inMix[1]}`}
    if (path.split('/').filter(Boolean).length < (host === 'soundcloud.com' ? 2 : 1)) return {error: 'That SoundCloud link doesn’t point at a track.'}
    return {url: u.href, kind: 'soundcloud', ref: `https://${host}${u.pathname}`}
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    /* vimeo.com/123, vimeo.com/123/abc (an unlisted video's key), player.vimeo.com/video/123?h=abc */
    const m = /^\/(?:video\/)?(\d+)(?:\/([0-9a-f]+))?\/?$/.exec(u.pathname)
    if (!m) return {error: 'That Vimeo link doesn’t point at a video.'}
    const key = m[2] ?? u.searchParams.get('h')
    return {url: u.href, kind: 'vimeo', ref: key ? `${m[1]}?h=${key}` : m[1]!}
  }
  if (host === 'mixcloud.com') {
    const parts = u.pathname.split('/').filter(Boolean)
    if (parts.length !== 2) return {error: 'That Mixcloud link doesn’t point at a show.'}
    return {url: u.href, kind: 'mixcloud', ref: `/${parts[0]}/${parts[1]}/`, title: decodeURIComponent(parts[1]!).replace(/-/g, ' ')}
  }
  /* Spotify's player plays only previews unless you're signed in to Spotify in that browser, so it isn't offered. */
  if (host.endsWith('spotify.com')) return {error: 'Horizon Amp doesn’t play Spotify: its player only gives previews unless you’re signed in to Spotify.'}
  if (host.endsWith('bandcamp.com')) {
    return {error: 'Bandcamp’s player needs its embed code: on the song’s page choose Share, then Embed, copy the code and paste it here.'}
  }
  if (AUDIO_FILE.test(u.pathname)) {
    const file = decodeURIComponent(u.pathname.split('/').pop() ?? '').replace(AUDIO_FILE, '')
    return {url: u.href, kind: 'audio', ref: u.href, ...(file ? {title: file} : {})}
  }
  return {error: 'Paste a song link from YouTube, YouTube Music, SoundCloud, Mixcloud or Vimeo, Bandcamp’s embed code, an Internet Archive item, or a link to an audio file.'}
}

const music = createRoot(() => {
  const [state, set] = createStore<{
    lists: Playlist[]
    /** The list shown in the player's panel. */
    shownList: string
    /** What's playing (or paused): its list and song. */
    current?: {listId: string; songId: string}
    status: PlayStatus
    repeat: Repeat
  }>({
    lists: [{id: 'mine', name: 'My songs', owner: {kind: 'me'}, songs: []}],
    shownList: 'mine',
    status: 'idle',
    repeat: 'off',
  })
  const [engine, setEngine] = createSignal<Engine>()
  return {state, set, engine, setEngine}
})

export const musicState = music.state
export const setMusicEngine = music.setEngine
const set = music.set

const listOf = (listId: string) => music.state.lists.find((l) => l.id === listId)

/*
 * When each of your lists last changed on this device, so syncing (a prism
 * module an operator turns on, state/music-sync.ts) knows which copy is
 * newer. A list nobody changed here has no time, and any copy beats it.
 */
const stamps = new Map<string, string>()
const changeListeners = new Set<(listId: string) => void>()
function touched(listId: string) {
  const l = listOf(listId)
  if (l && l.owner.kind !== 'me') return
  stamps.set(listId, new Date().toISOString())
  changeListeners.forEach((f) => f(listId))
}
/** Your list changed here (added, edited or removed). Returns the stop. */
export function onListChange(f: (listId: string) => void): () => void {
  changeListeners.add(f)
  return () => changeListeners.delete(f)
}
export const listStamp = (listId: string) => stamps.get(listId)
/** One of your lists as it syncs: its name and songs, or null once removed. */
export type ListValue = {name: string; songs: Song[]} | null
export function listValue(listId: string): ListValue {
  const l = listOf(listId)
  return l && l.owner.kind === 'me' ? {name: l.name, songs: l.songs.map((x) => ({...x}))} : null
}
/** Lists from another device put in place (a null removes one), keeping their change times. */
export function applySyncedLists(entries: Record<string, {value: ListValue; updatedAt: string}>) {
  for (const [listId, e] of Object.entries(entries)) {
    const v = e.value
    if (!v) {
      if (music.state.current?.listId === listId) stop(true)
      set('lists', (all) => all.filter((l) => l.id !== listId))
    } else if (listOf(listId)) {
      set('lists', (l) => l.id === listId, (l) => ({...l, name: v.name, songs: v.songs}))
    } else {
      set('lists', (all) => [...all, {id: listId, name: v.name, owner: {kind: 'me' as const}, songs: v.songs}])
    }
    stamps.set(listId, e.updatedAt)
  }
  if (!listOf(music.state.shownList)) set('shownList', music.state.lists[0]?.id ?? '')
}
export const currentSong = () => {
  const c = music.state.current
  return c ? listOf(c.listId)?.songs.find((s) => s.id === c.songId) : undefined
}
export const currentList = () => (music.state.current ? listOf(music.state.current.listId) : undefined)

export function addList(name: string): string {
  const listId = id('list')
  set('lists', (all) => [...all, {id: listId, name: name.trim() || 'New list', owner: {kind: 'me'}, songs: []}])
  set('shownList', listId)
  touched(listId)
  return listId
}

export function removeList(listId: string) {
  if (music.state.current?.listId === listId) stop(true)
  const mine = listOf(listId)?.owner.kind === 'me'
  set('lists', (all) => all.filter((l) => l.id !== listId))
  if (mine) {
    stamps.set(listId, new Date().toISOString())
    changeListeners.forEach((f) => f(listId))
  }
  if (music.state.shownList === listId) set('shownList', music.state.lists[0]?.id ?? '')
}

export const showList = (listId: string) => set('shownList', listId)

/*
 * Another member's shared songs (the ones they ticked "plays for others"),
 * as a list of theirs beside yours: put in when you open their profile,
 * updated each time, never synced as yours. Empty, it goes (unless it's
 * playing, which carries on to the end of the song).
 */
export function putMemberList(owner: {did: string; handle: string}, name: string, songs: Song[]) {
  const listId = `member:${owner.did}`
  const there = listOf(listId)
  if (!songs.length) {
    if (there && music.state.current?.listId !== listId) {
      set('lists', (all) => all.filter((l) => l.id !== listId))
      if (music.state.shownList === listId) set('shownList', music.state.lists[0]?.id ?? '')
    }
    return
  }
  if (there) set('lists', (l) => l.id === listId, (l) => ({...l, name, songs}))
  else set('lists', (all) => [...all, {id: listId, name, owner: {kind: 'member' as const, did: owner.did, handle: owner.handle}, songs}])
}

/*
 * Add a song by its link. A SoundCloud link is looked up first with
 * SoundCloud's own oEmbed, for its title and the track's lasting address
 * (share links with tracking bits and short links can trip up the player;
 * the address SoundCloud gives back always plays). One SoundCloud won't
 * hand out (a short link to a mix made for you, a private track) isn't
 * added: the answer says why.
 *
 * A playlist link (YouTube, YouTube Music or SoundCloud) adds its songs as
 * a new list of yours, named after the playlist, and shows it; their names
 * fill in as they're found.
 */
export async function addSong(listId: string, url: string): Promise<{error?: string; note?: string}> {
  const ytList = youTubePlaylistId(url)
  if (ytList) {
    const found = await readYouTubePlaylist(ytList)
    /* A video in a list that couldn't be read: that video, on its own. */
    if (!('error' in found && found.error && /[?&]v=/.test(url))) return addPlaylist(found)
  }
  const archive = archiveItemId(url)
  if (archive) return addPlaylist(await readArchiveItem(archive))
  const s = songFromUrl(url)
  if ('error' in s) return {error: s.error}
  let song = {...s, id: id('song'), shared: false} as Song
  if (s.kind === 'soundcloud') {
    const found = await lookUpSoundCloud(s.ref)
    if (found === 'missing') {
      return {
        error:
          new URL(s.url).hostname === 'on.soundcloud.com'
            ? 'SoundCloud won’t share that short link with other players (mixes made for you do this). Untick “Shorten link” on SoundCloud and paste the long one.'
            : 'SoundCloud says that track isn’t public, or doesn’t exist.',
      }
    }
    if (found && /\/playlists\//.test(found.ref)) return addPlaylist(await readSoundCloudPlaylist(found.ref, found.title))
    if (found) song = {...song, ref: found.ref, ...(found.title ? {title: found.title} : {})}
  }
  set('lists', (l) => l.id === listId, 'songs', (songs) => [...songs, song])
  touched(listId)
  return {}
}

function addPlaylist(found: FoundList): {error?: string; note?: string} {
  if ('error' in found) return {error: found.error}
  const songs: Song[] = found.songs.map((f) => ({...f, id: id('song'), shared: false}))
  const name = found.name?.trim() || 'New list'
  const listId = addList(name)
  set('lists', (l) => l.id === listId, 'songs', songs)
  touched(listId)
  void fillTitles(songs, noteTitle)
  const n = songs.length
  return {note: `Added ${n} song${n === 1 ? '' : 's'} as a new list, “${name}”.${n >= MAX_PLAYLIST_SONGS ? ` (The first ${MAX_PLAYLIST_SONGS}.)` : ''}`}
}

async function lookUpSoundCloud(ref: string): Promise<{ref: string; title?: string} | 'missing' | undefined> {
  try {
    const r = await fetch(`https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(ref)}`)
    if (r.status === 404 || r.status === 403) return 'missing'
    if (!r.ok) return undefined
    const j = (await r.json()) as {title?: string; html?: string}
    const src = /src="([^"]+)"/.exec(j.html ?? '')?.[1]
    const lasting = src ? new URL(src.replace(/&amp;/g, '&')).searchParams.get('url') : null
    return {ref: lasting ?? ref, title: j.title}
  } catch {
    /* SoundCloud didn't answer: played from the link as given. */
    return undefined
  }
}

export function removeSong(listId: string, songId: string) {
  if (music.state.current?.songId === songId) stop(true)
  set('lists', (l) => l.id === listId, 'songs', (songs) => songs.filter((s) => s.id !== songId))
  touched(listId)
}

export function moveSong(listId: string, songId: string, by: -1 | 1) {
  set(
    'lists',
    (l) => l.id === listId,
    produce((l: Playlist) => {
      const i = l.songs.findIndex((s) => s.id === songId)
      const j = i + by
      if (i < 0 || j < 0 || j >= l.songs.length) return
      const [s] = l.songs.splice(i, 1)
      l.songs.splice(j, 0, s!)
    }),
  )
  touched(listId)
}

export function setShared(listId: string, songId: string, shared: boolean) {
  set('lists', (l) => l.id === listId, 'songs', (s) => s.id === songId, 'shared', shared)
  touched(listId)
}

/** The title the player found for a song, kept so the list shows it. */
export function noteTitle(songId: string, title: string) {
  if (!title) return
  const where = music.state.lists.filter((l) => l.songs.some((x) => x.id === songId && x.title !== title)).map((l) => l.id)
  if (!where.length) return
  set('lists', () => true, 'songs', (s) => s.id === songId && s.title !== title, 'title', title)
  where.forEach(touched)
}

export function playSong(listId: string, songId: string) {
  const song = listOf(listId)?.songs.find((x) => x.id === songId)
  const same = music.state.current?.songId === songId && music.state.current.listId === listId
  if (same) {
    music.engine()?.play()
    set('status', 'playing')
    return
  }
  set('current', {listId, songId})
  /* One Horizon Amp can't drive starts paused: its own play button starts it. */
  set('status', song && uncontrolled(song.kind) ? 'paused' : 'loading')
}

export function play() {
  if (!music.state.current) {
    const list = listOf(music.state.shownList) ?? music.state.lists.find((l) => l.songs.length)
    const first = list?.songs[0]
    if (list && first) playSong(list.id, first.id)
    return
  }
  music.engine()?.play()
  set('status', 'playing')
}

export function pause() {
  music.engine()?.pause()
  set('status', 'paused')
}

export const toggle = () => (music.state.status === 'playing' || music.state.status === 'loading' ? pause() : play())

/** Stop: back to the start of the song, paused; `clear` lets go of it altogether. */
export function stop(clear = false) {
  if (clear) {
    set('current', undefined)
    set('status', 'idle')
    return
  }
  music.engine()?.restart()
  music.engine()?.pause()
  set('status', 'paused')
}

/** Next song in the list (wrapping round when repeating all). */
export function next() {
  const c = music.state.current
  const list = currentList()
  if (!c || !list) return
  const i = list.songs.findIndex((s) => s.id === c.songId)
  const n = list.songs[i + 1] ?? (music.state.repeat === 'all' ? list.songs[0] : undefined)
  if (n && n.id !== c.songId) playSong(list.id, n.id)
  else if (n) music.engine()?.restart()
  else stop()
}

export function previous() {
  const c = music.state.current
  const list = currentList()
  if (!c || !list) return
  const i = list.songs.findIndex((s) => s.id === c.songId)
  const p = list.songs[i - 1] ?? (music.state.repeat === 'all' ? list.songs[list.songs.length - 1] : undefined)
  if (p && p.id !== c.songId) playSong(list.id, p.id)
  else music.engine()?.restart()
}

/** A song came to its end: again (repeat one), the next one, or stop. */
export function ended() {
  if (music.state.repeat === 'one') {
    music.engine()?.restart()
    music.engine()?.play()
    return
  }
  next()
}

export const cycleRepeat = () => set('repeat', (r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'))
export const setStatus = (s: PlayStatus) => set('status', s)

/*
 * Volume, 0 to 100, and muting (which keeps the level to come back to).
 * A per-device choice, kept in this browser: how loud suits the speakers
 * at hand, so it doesn't follow you to other devices.
 */
const VOLUME_KEY = 'horizon-solid:music-volume'
function readVolume(): {level: number; muted: boolean} {
  try {
    const v = JSON.parse(localStorage.getItem(VOLUME_KEY) ?? 'null') as {level?: unknown; muted?: unknown} | null
    const level = typeof v?.level === 'number' && v.level >= 0 && v.level <= 100 ? Math.round(v.level) : 80
    return {level, muted: v?.muted === true}
  } catch {
    return {level: 80, muted: false}
  }
}
const [volumeState, setVolumeState] = createRoot(() => createSignal(readVolume()))
export const volume = volumeState
/** What the engine should play at now. */
export const heardVolume = () => (volumeState().muted ? 0 : volumeState().level)

function saveVolume(v: {level: number; muted: boolean}) {
  setVolumeState(v)
  try {
    localStorage.setItem(VOLUME_KEY, JSON.stringify(v))
  } catch {
    /* Storage blocked: the level holds for this visit. */
  }
  music.engine()?.volume(heardVolume())
}

/** A new level; moving it up from nothing unmutes. */
export function setVolume(level: number) {
  const l = Math.max(0, Math.min(100, Math.round(level)))
  saveVolume({level: l, muted: l === 0 ? volumeState().muted : false})
}

export function toggleMute() {
  const v = volumeState()
  /* Unmuting at nothing would be silent still: back to a level you can hear. */
  if (v.muted || v.level === 0) saveVolume({level: v.level || 50, muted: false})
  else saveVolume({...v, muted: true})
}
