import {createEffect, createSignal, createUniqueId, For, on, onCleanup, onMount, Show} from 'solid-js'

import {
  addList,
  addSong,
  currentList,
  currentSong,
  cycleRepeat,
  ended,
  moveSong,
  musicState,
  next,
  noteTitle,
  play,
  playSong,
  previous,
  removeList,
  removeSong,
  setMusicEngine,
  setShared,
  setStatus,
  showList,
  type Song,
  stop,
  toggle,
} from '../state/music'
import {ArrowDownIcon, ArrowUpIcon, TrashIcon} from './Icons'
import {createPopOut, PopOutFrame} from './PopOut'

/*
 * The music player in the header, Winamp and old MySpace style: a strip
 * with previous, play/pause, stop, next, repeat (off, all, one) and the
 * song's name scrolling by; its list button opens the playlists (pick a
 * list, + for a new one, add a song by its YouTube, YouTube Music or
 * SoundCloud link, reorder, remove, and tick the ones that play for others
 * too). The song plays in a small window of its own you can move (never
 * below the 200px YouTube's rules ask for), shown while it plays and out
 * of the way while paused; it keeps playing as you move around Horizon.
 * The strip itself can be dragged anywhere along the header by its grip.
 */
const svg = (...d: string[]) => (
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <For each={d}>{(p) => <path d={p} />}</For>
  </svg>
)
const PlayG = () => svg('M7 5v14l12-7z')
const PauseG = () => svg('M6 5h4v14H6zM14 5h4v14h-4z')
const StopG = () => svg('M6 6h12v12H6z')
const PrevG = () => svg('M6 5h2v14H6zM20 5v14L9 12z')
const NextG = () => svg('M16 5h2v14h-2zM4 5v14l11-7z')
const RepeatG = () => svg('M5 9a4 4 0 0 1 4-4h9M15 2l3 3-3 3M19 15a4 4 0 0 1-4 4H6M9 22l-3-3 3-3')
const ListG = () => svg('M4 6h11M4 11h11M4 16h7M18 14v6M18 14l3-1')

const songName = (s: Song) => s.title || (s.kind === 'soundcloud' ? decodeURIComponent(s.ref.split('/').filter(Boolean).slice(-1)[0] ?? 'SoundCloud track').replace(/-/g, ' ') : 'YouTube video')
/* Whether the playlist panel is open (the tucked-in player shows over its slot then). */
const [panelOpen, setPanelOpen] = createSignal(false)

const repeatLabel = () => ({off: 'Repeat: off', all: 'Repeat: all songs', one: 'Repeat: this song'})[musicState.repeat]

/*
 * Where the strip sits along the header: 0 at the left edge, 1 at the
 * right (where it starts). Kept on this device (a per-device preference).
 */
const AT_KEY = 'horizon-solid:music-at'
function readAt() {
  try {
    const v = Number(localStorage.getItem(AT_KEY))
    return localStorage.getItem(AT_KEY) !== null && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1
  } catch {
    return 1
  }
}
function saveAt(v: number) {
  try {
    localStorage.setItem(AT_KEY, String(v))
  } catch {
    /* Storage blocked: lasts until reload. */
  }
}

export function MusicStrip() {
  const id = createUniqueId()
  const [at, setAt] = createSignal(readAt())
  const [room, setRoom] = createSignal(0)
  const measure = () => {
    const parent = wrap?.offsetParent as HTMLElement | null
    if (wrap && parent) setRoom(Math.max(0, parent.clientWidth - wrap.offsetWidth - 32))
  }
  onMount(() => {
    measure()
    const ro = new ResizeObserver(measure)
    if (wrap) ro.observe(wrap)
    if (wrap?.offsetParent) ro.observe(wrap.offsetParent)
    onCleanup(() => ro.disconnect())
  })
  /* Dragged by its grip, or moved with the arrow keys on it (Shift for bigger steps). */
  const drag = (e: PointerEvent) => {
    if (e.button !== 0 || !wrap) return
    e.preventDefault()
    const start = e.clientX
    const from = at()
    const r = room() || 1
    const move = (ev: PointerEvent) => setAt(Math.max(0, Math.min(1, from + (ev.clientX - start) / r)))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      wrap?.classList.remove('dragging')
      saveAt(at())
    }
    wrap.classList.add('dragging')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const nudge = (e: KeyboardEvent) => {
    const step = (e.shiftKey ? 120 : 30) / (room() || 1)
    const d = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : e.key === 'Home' ? -1 : e.key === 'End' ? 1 : 0
    if (!d) return
    e.preventDefault()
    setAt(Math.max(0, Math.min(1, at() + d)))
    saveAt(at())
  }
  const open = panelOpen
  const setOpen = setPanelOpen
  let wrap: HTMLDivElement | undefined
  let listBtn: HTMLButtonElement | undefined
  const playing = () => musicState.status === 'playing' || musicState.status === 'loading'
  const song = currentSong
  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) listBtn?.focus()
  }
  const onDoc = (e: PointerEvent) => {
    if (!open()) return
    const t = e.target as Element
    if (wrap?.contains(t) || t.closest?.('.music-stage')) return
    close(false)
  }
  document.addEventListener('pointerdown', onDoc, true)
  onCleanup(() => document.removeEventListener('pointerdown', onDoc, true))
  return (
    <div
      class="music"
      ref={wrap}
      style={{left: `${16 + at() * room()}px`}}
      role="group"
      aria-label="Music player"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open()) {
          e.preventDefault()
          close()
        }
      }}
    >
      <div class="music-strip">
        <button
          type="button"
          class="music-grip"
          aria-label="Move the music player along the header (arrow keys)"
          title="Drag to move"
          onPointerDown={drag}
          onKeyDown={nudge}
        >
          <span aria-hidden="true">⠿</span>
        </button>
        <button type="button" class="music-btn" aria-label="Previous song" title="Previous" onClick={previous} disabled={!song()}>
          <PrevG />
        </button>
        <button type="button" class="music-btn music-main" aria-label={playing() ? 'Pause' : 'Play'} title={playing() ? 'Pause' : 'Play'} onClick={toggle}>
          <Show when={playing()} fallback={<PlayG />}>
            <PauseG />
          </Show>
        </button>
        <button type="button" class="music-btn" aria-label="Stop" title="Stop" onClick={() => stop()} disabled={!song()}>
          <StopG />
        </button>
        <button type="button" class="music-btn" aria-label="Next song" title="Next" onClick={next} disabled={!song()}>
          <NextG />
        </button>
        <button type="button" class="music-btn music-repeat" aria-label={repeatLabel()} title={repeatLabel()} aria-pressed={musicState.repeat !== 'off'} onClick={cycleRepeat}>
          <RepeatG />
          <Show when={musicState.repeat === 'one'}>
            <span class="music-one" aria-hidden="true">
              1
            </span>
          </Show>
        </button>
        {/* What's playing, scrolling by as on old players. */}
        <div class="music-title" aria-live="polite" title={song() ? songName(song()!) : undefined}>
          <span class="music-title-text" classList={{rolling: !!song() && songName(song()!).length > 22}}>
            {song() ? songName(song()!) : 'No song playing'}
          </span>
        </div>
        <button
          ref={listBtn}
          type="button"
          class="music-btn"
          aria-label="Playlists"
          title="Playlists"
          aria-expanded={open()}
          aria-controls={`${id}-panel`}
          onClick={() => setOpen(!open())}
        >
          <ListG />
        </button>
      </div>
      <MusicPanel id={`${id}-panel`} open={open()} />
    </div>
  )
}

function MusicPanel(props: {id: string; open: boolean}) {
  const id = createUniqueId()
  const [url, setUrl] = createSignal('')
  const [error, setError] = createSignal<string>()
  const [naming, setNaming] = createSignal(false)
  const [newName, setNewName] = createSignal('')
  const list = () => musicState.lists.find((l) => l.id === musicState.shownList) ?? musicState.lists[0]
  /* Lists of yours first, then other members' under their names. */
  const mine = () => musicState.lists.filter((l) => l.owner.kind === 'me')
  const theirs = () => musicState.lists.filter((l) => l.owner.kind === 'member')
  const [adding, setAdding] = createSignal(false)
  const add = async () => {
    const l = list()
    if (!l || !url().trim() || adding()) return
    setAdding(true)
    const err = await addSong(l.id, url())
    setAdding(false)
    setError(err)
    if (!err) setUrl('')
  }
  return (
    <section id={props.id} class="music-panel" classList={{open: props.open}} aria-label="Playlists" inert={!props.open}>
      <div class="music-lists">
        <label class="sr" for={`${id}-list`}>
          Playlist
        </label>
        <select id={`${id}-list`} class="input" value={list()?.id} onChange={(e) => showList(e.currentTarget.value)}>
          <optgroup label="Your lists">
            <For each={mine()}>{(l) => <option value={l.id}>{l.name}</option>}</For>
          </optgroup>
          <Show when={theirs().length}>
            <optgroup label="Others’ lists">
              <For each={theirs()}>{(l) => <option value={l.id}>{`${l.name} (@${(l.owner as {handle: string}).handle})`}</option>}</For>
            </optgroup>
          </Show>
        </select>
        <button type="button" class="music-btn" aria-label="New playlist" title="New playlist" onClick={() => setNaming(!naming())} aria-expanded={naming()}>
          <span aria-hidden="true">+</span>
        </button>
        <Show when={list() && musicState.lists.length > 1}>
          <button type="button" class="music-btn" aria-label={`Delete the list ${list()!.name}`} title="Delete this list" onClick={() => removeList(list()!.id)}>
            <TrashIcon />
          </button>
        </Show>
      </div>
      <Show when={naming()}>
        <form
          class="music-row-form"
          onSubmit={(e) => {
            e.preventDefault()
            addList(newName())
            setNewName('')
            setNaming(false)
          }}
        >
          <label class="sr" for={`${id}-name`}>
            New list's name
          </label>
          <input id={`${id}-name`} class="input" placeholder="List name" value={newName()} maxLength={64} ref={(el) => queueMicrotask(() => el.focus())} onInput={(e) => setNewName(e.currentTarget.value)} />
          <button type="submit" class="btn primary">
            Make it
          </button>
        </form>
      </Show>

      <Show when={list()}>
        {(l) => (
          <>
            <Show when={l().songs.length} fallback={<p class="muted music-empty">No songs yet. Paste a YouTube or SoundCloud link below.</p>}>
              <ol class="music-songs" aria-label={`Songs in ${l().name}`}>
                <For each={l().songs}>
                  {(s, i) => {
                    const isCurrent = () => musicState.current?.songId === s.id
                    return (
                      <li class="music-song" classList={{current: isCurrent()}}>
                        <button
                          type="button"
                          class="music-song-play"
                          aria-current={isCurrent() ? 'true' : undefined}
                          onClick={() => (isCurrent() ? toggle() : playSong(l().id, s.id))}
                        >
                          <span class="music-song-kind" aria-hidden="true">
                            {s.kind === 'soundcloud' ? '☁' : '▶'}
                          </span>
                          <span class="music-song-name">{songName(s)}</span>
                          <span class="sr">{isCurrent() ? (musicState.status === 'playing' ? ', playing' : ', paused') : ''}</span>
                        </button>
                        <Show when={l().owner.kind === 'me'}>
                          <label class="music-share" title="Plays for others too (your profile songs)">
                            <input type="checkbox" checked={s.shared} onChange={(e) => setShared(l().id, s.id, e.currentTarget.checked)} />
                            <span class="sr">Plays for others too: {songName(s)}</span>
                          </label>
                          <button type="button" class="ep-icon-btn" disabled={i() === 0} aria-label={`Move ${songName(s)} up`} onClick={() => moveSong(l().id, s.id, -1)}>
                            <ArrowUpIcon />
                          </button>
                          <button type="button" class="ep-icon-btn" disabled={i() === l().songs.length - 1} aria-label={`Move ${songName(s)} down`} onClick={() => moveSong(l().id, s.id, 1)}>
                            <ArrowDownIcon />
                          </button>
                          <button type="button" class="ep-icon-btn" aria-label={`Remove ${songName(s)}`} onClick={() => removeSong(l().id, s.id)}>
                            <TrashIcon />
                          </button>
                        </Show>
                      </li>
                    )
                  }}
                </For>
              </ol>
            </Show>
            <Show when={l().owner.kind === 'me'}>
              <form
                class="music-row-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  void add()
                }}
              >
                <label class="sr" for={`${id}-url`}>
                  Song link
                </label>
                <input
                  id={`${id}-url`}
                  class="input"
                  type="url"
                  placeholder="Paste a YouTube or SoundCloud link"
                  value={url()}
                  aria-invalid={!!error()}
                  aria-describedby={error() ? `${id}-err` : undefined}
                  onInput={(e) => {
                    setUrl(e.currentTarget.value)
                    setError(undefined)
                  }}
                />
                <button type="submit" class="btn" disabled={!url().trim() || adding()} aria-busy={adding()}>
                  {adding() ? 'Adding…' : 'Add'}
                </button>
              </form>
              <Show when={error()}>
                <p id={`${id}-err`} class="ep-warn" role="alert">
                  {error()}
                </p>
              </Show>
              <p class="music-hint">Ticked songs will play for others on your profile once sharing is built.</p>
            </Show>
          </>
        )}
      </Show>
    </section>
  )
}

/*
 * The playing song's own window, mounted once for the whole app so music
 * carries on wherever you go. One engine per song: YouTube through
 * Horizon's own player page, SoundCloud through its widget.
 */
export function MusicStage() {
  const song = currentSong
  /*
   * A small window you can only move (by its bar): never smaller than
   * YouTube allows its player to be (200 high, inside its 2px border), in
   * sight whenever a song plays, and out of the way while paused or stopped
   * (still loaded underneath, so play picks up at once).
   */
  const ctl = createPopOut(() => 16 / 9, 204)
  createEffect(
    on(
      () => !!song(),
      (has) => {
        if (has && !ctl.active()) ctl.open()
      },
    ),
  )
  const showing = () => musicState.status === 'playing' || musicState.status === 'loading'
  return (
    <Show when={song()} keyed>
      {(s) => (
        <div class="music-stage" classList={{resting: !showing()}} aria-hidden={showing() ? undefined : 'true'} inert={!showing()}>
          <PopOutFrame ctl={ctl} title={`♫ ${songName(s)}`} class="music-frame" fixed>
            <Show when={s.kind === 'youtube'} fallback={<SoundCloudEngine song={s} />}>
              <YouTubeEngine song={s} />
            </Show>
          </PopOutFrame>
        </div>
      )}
    </Show>
  )
}

function YouTubeEngine(props: {song: Song}) {
  let frame: HTMLIFrameElement | undefined
  const send = (cmd: string, arg?: number) => frame?.contentWindow?.postMessage({hz: 'yt', cmd, arg}, location.origin)
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return
    const m = e.data as {hz?: string; state?: number; title?: string}
    if (m?.hz !== 'yt') return
    if (m.title) noteTitle(props.song.id, m.title)
    if (m.state === 1) setStatus('playing')
    else if (m.state === 2 && musicState.status !== 'paused') setStatus('paused')
  }
  /* The end, once: the page reports every quarter second. */
  let endedOnce = false
  const onEnd = (e: MessageEvent) => {
    if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return
    const m = e.data as {hz?: string; state?: number}
    if (m?.hz !== 'yt') return
    if (m.state === 0 && !endedOnce) {
      endedOnce = true
      ended()
    } else if (m.state === 1) endedOnce = false
  }
  window.addEventListener('message', onMessage)
  window.addEventListener('message', onEnd)
  onCleanup(() => {
    window.removeEventListener('message', onMessage)
    window.removeEventListener('message', onEnd)
  })
  setMusicEngine({play: () => send('play'), pause: () => send('pause'), restart: () => send('seek', 0)})
  onCleanup(() => setMusicEngine(undefined))
  return (
    <iframe
      ref={frame}
      class="music-iframe"
      title={`YouTube player: ${songName(props.song)}`}
      src={`/iframe/youtube.html?videoId=${encodeURIComponent(props.song.ref)}`}
      allow="autoplay; encrypted-media; picture-in-picture"
    />
  )
}

/* SoundCloud's widget, driven through its own API script. */
type ScWidget = {
  play: () => void
  pause: () => void
  seekTo: (ms: number) => void
  bind: (ev: string, f: () => void) => void
  getCurrentSound: (f: (s: {title?: string} | null) => void) => void
}
type ScGlobal = {Widget: ((el: HTMLIFrameElement) => ScWidget) & {Events: Record<string, string>}}
let scApi: Promise<ScGlobal> | undefined
function loadScApi(): Promise<ScGlobal> {
  scApi ??= new Promise((resolve, reject) => {
    const w = window as unknown as {SC?: ScGlobal}
    if (w.SC?.Widget) return resolve(w.SC)
    const tag = document.createElement('script')
    tag.src = 'https://w.soundcloud.com/player/api.js'
    tag.onload = () => (w.SC ? resolve(w.SC) : reject(new Error('SoundCloud player unavailable')))
    tag.onerror = () => {
      scApi = undefined
      reject(new Error('SoundCloud player unavailable'))
    }
    document.head.appendChild(tag)
  })
  return scApi
}

function SoundCloudEngine(props: {song: Song}) {
  let frame: HTMLIFrameElement | undefined
  let widget: ScWidget | undefined
  const src = `https://w.soundcloud.com/player/?url=${encodeURIComponent(props.song.ref)}&auto_play=true&visual=true&show_comments=false&hide_related=true&show_reposts=false&show_teaser=false`
  onMount(() => {
    void loadScApi().then(
      (SC) => {
        if (!frame) return
        const w = SC.Widget(frame)
        widget = w
        const E = SC.Widget.Events
        w.bind(E.READY!, () => w.getCurrentSound((s) => s?.title && noteTitle(props.song.id, s.title)))
        w.bind(E.PLAY!, () => setStatus('playing'))
        w.bind(E.PAUSE!, () => musicState.status !== 'paused' && setStatus('paused'))
        w.bind(E.FINISH!, () => ended())
      },
      () => setStatus('paused'),
    )
  })
  setMusicEngine({play: () => widget?.play(), pause: () => widget?.pause(), restart: () => widget?.seekTo(0)})
  onCleanup(() => setMusicEngine(undefined))
  return <iframe ref={frame} class="music-iframe" title={`SoundCloud player: ${songName(props.song)}`} src={src} allow="autoplay; encrypted-media" />
}

/* Re-exported for the Shell. */
export {currentList, play}
