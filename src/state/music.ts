import {createRoot, createSignal} from 'solid-js'
import {createStore, produce} from 'solid-js/store'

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
 * (your profile songs), stored but not used yet.
 */
export type SongKind = 'youtube' | 'soundcloud'
export type Song = {id: string; url: string; kind: SongKind; ref: string; title?: string; shared: boolean}
export type ListOwner = {kind: 'me'} | {kind: 'member'; did: string; handle: string}
export type Playlist = {id: string; name: string; owner: ListOwner; songs: Song[]}
export type Repeat = 'off' | 'all' | 'one'
export type PlayStatus = 'idle' | 'loading' | 'playing' | 'paused'

/** What actually plays the current song (the player window registers it). */
export type Engine = {play: () => void; pause: () => void; restart: () => void}

let nextId = 0
const id = (p: string) => `${p}-${Date.now().toString(36)}-${(nextId++).toString(36)}`

/** A link to a song this player can play, or a reason it can't. */
export function songFromUrl(raw: string): Omit<Song, 'id' | 'shared'> | {error: string} {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return {error: 'That doesn’t look like a link.'}
  }
  const host = u.hostname.replace(/^(www\.|m\.)/, '')
  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
    let v: string | null = null
    if (host === 'youtu.be') v = u.pathname.slice(1).split('/')[0] || null
    else if (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/embed/') || u.pathname.startsWith('/live/')) v = u.pathname.split('/')[2] || null
    else v = u.searchParams.get('v')
    if (!v || !/^[a-zA-Z0-9_-]{11}$/.test(v)) return {error: 'That YouTube link doesn’t point at a video.'}
    return {url: u.href, kind: 'youtube', ref: v}
  }
  if (host === 'soundcloud.com' || host === 'on.soundcloud.com') {
    if (u.pathname.split('/').filter(Boolean).length < (host === 'on.soundcloud.com' ? 1 : 2)) return {error: 'That SoundCloud link doesn’t point at a track.'}
    return {url: `https://${host}${u.pathname}`, kind: 'soundcloud', ref: `https://${host}${u.pathname}`}
  }
  return {error: 'Paste a YouTube, YouTube Music or SoundCloud link.'}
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
    /** The player window: in its own floating window, or tucked into the panel. */
    floating: boolean
  }>({
    lists: [{id: 'mine', name: 'My songs', owner: {kind: 'me'}, songs: []}],
    shownList: 'mine',
    status: 'idle',
    repeat: 'off',
    floating: true,
  })
  const [engine, setEngine] = createSignal<Engine>()
  return {state, set, engine, setEngine}
})

export const musicState = music.state
export const setMusicEngine = music.setEngine
const set = music.set

const listOf = (listId: string) => music.state.lists.find((l) => l.id === listId)
export const currentSong = () => {
  const c = music.state.current
  return c ? listOf(c.listId)?.songs.find((s) => s.id === c.songId) : undefined
}
export const currentList = () => (music.state.current ? listOf(music.state.current.listId) : undefined)

export function addList(name: string): string {
  const listId = id('list')
  set('lists', (all) => [...all, {id: listId, name: name.trim() || 'New list', owner: {kind: 'me'}, songs: []}])
  set('shownList', listId)
  return listId
}

export function removeList(listId: string) {
  if (music.state.current?.listId === listId) stop(true)
  set('lists', (all) => all.filter((l) => l.id !== listId))
  if (music.state.shownList === listId) set('shownList', music.state.lists[0]?.id ?? '')
}

export const showList = (listId: string) => set('shownList', listId)

export function addSong(listId: string, url: string): string | undefined {
  const s = songFromUrl(url)
  if ('error' in s) return s.error
  set(
    'lists',
    (l) => l.id === listId,
    'songs',
    (songs) => [...songs, {...s, id: id('song'), shared: false}],
  )
  return undefined
}

export function removeSong(listId: string, songId: string) {
  if (music.state.current?.songId === songId) stop(true)
  set('lists', (l) => l.id === listId, 'songs', (songs) => songs.filter((s) => s.id !== songId))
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
}

export const setShared = (listId: string, songId: string, shared: boolean) =>
  set('lists', (l) => l.id === listId, 'songs', (s) => s.id === songId, 'shared', shared)

/** The title the player found for a song, kept so the list shows it. */
export function noteTitle(songId: string, title: string) {
  if (!title) return
  set('lists', () => true, 'songs', (s) => s.id === songId && s.title !== title, 'title', title)
}

export function playSong(listId: string, songId: string) {
  const same = music.state.current?.songId === songId && music.state.current.listId === listId
  if (same) {
    music.engine()?.play()
    set('status', 'playing')
    return
  }
  set('current', {listId, songId})
  set('status', 'loading')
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
export const setFloating = (f: boolean) => set('floating', f)
