import {createEffect, createRoot, createSignal, createUniqueId, For, Match, on, onCleanup, onMount, Show, Switch} from 'solid-js'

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
  heardVolume,
  setMusicEngine,
  setVolume,
  toggleMute,
  volume,
  setShared,
  setStatus,
  showList,
  type Song,
  type SongKind,
  uncontrolled,
  stop,
  toggle,
} from '../state/music'
import {ArrowDownIcon, ArrowUpIcon, TrashIcon} from './Icons'
import {focusAfter, neighbourOf} from '../lib/focus'
import {createPopOut} from './PopOut'
import {phone} from '../lib/phone'
import {onPhoneLeave, phoneBack, phoneOverShown} from '../state/phone-nav'
import {Menu, type MenuItem} from './Menu'
import {announceDeck, closeInDeck, consumeDragClick, deckSlots, openInDeck, startDrag, suppressNextClick} from '../state/deck'
import {registerSynced, touchSynced} from '../state/synced'
import {setSettings, settings} from '../state/settings'
import {loadScApi, type ScWidget} from '../state/soundcloud'
import {lookUpShape, noteShape, songShape} from '../state/music-shape'
import {servesFeature, subscribePrismFeatures} from '#/horizon/routing/features'
import {watchMusicForVideos} from '../lib/audio-focus'

/*
 * The music player in the header, Winamp and old MySpace style: a strip
 * with previous, play/pause, stop, next, repeat (off, all, one) and the
 * song's name scrolling by; its list button opens the playlists (pick a
 * list, + for a new one, add a song by its YouTube, YouTube Music or
 * SoundCloud link, reorder, remove, and tick the ones that play for others
 * too). The song plays in a small window of its own you can move (never
 * below the 200px YouTube's rules ask for), shown while it plays and out
 * of the way while paused; it keeps playing as you move around Zenith.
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
/* A speaker: waves for the level, a cross when silent. */
const VolumeG = (props: {level: number}) => (
  <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M4 9h4l5-4v14l-5-4H4z" />
    <Show when={props.level > 0} fallback={<path d="M16.5 9.5l5 5M21.5 9.5l-5 5" />}>
      <path d="M16 9.5a3.5 3.5 0 0 1 0 5" />
      <Show when={props.level > 50}>
        <path d="M18.5 7a7 7 0 0 1 0 10" />
      </Show>
    </Show>
  </svg>
)
const ListG = () => svg('M4 6h11M4 11h11M4 16h7M18 14v6M18 14l3-1')

/*
 * Sharing songs with others ("plays for others too") is a prism module an
 * operator turns on (`music.share`); off unless your own prism lists it, so
 * an install without it never shows or fetches shared songs.
 */
const [featureTick, setFeatureTick] = createRoot(() => createSignal(0))
subscribePrismFeatures(() => setFeatureTick((t) => t + 1))
/* Shared songs come from the synced lists, so sharing needs the sync module on too. */
const sharingOn = () => (featureTick(), servesFeature('music.share') && servesFeature('music.sync'))

/*
 * Each player's own shape, so none is clipped: videos (and SoundCloud's
 * artwork) 16:9 and never under 200 high; Mixcloud's and Bandcamp's players
 * 120 high, as wide as there's room; an audio file has no
 * window at all (Zenith Amp's display is the whole player).
 */
const FIXED_HEIGHT: Partial<Record<SongKind, number>> = {mixcloud: 120, bandcamp: 120}
const fixedHeight = (k?: SongKind) => (k ? FIXED_HEIGHT[k] : undefined)
const HEADER_WINDOW_W = 400
/* A video's shape: its own when it's known (a Short is tall), else 16:9. */
const videoRatio = (s?: Song) => songShape(s) ?? 16 / 9
/* How tall a tall video plays in the floating and docked players. */
const TALL_SLOT_H = 400
/* The slot over which the video's drawn: its own shape for videos (tall ones narrower, centred); a fixed height for Mixcloud and Bandcamp. */
function slotStyle(s?: Song): Record<string, string> | undefined {
  const h = fixedHeight(s?.kind)
  if (h) return {height: `${h}px`, 'aspect-ratio': 'auto', 'min-height': '0'}
  const r = videoRatio(s)
  if (!s || s.kind === 'soundcloud' || r >= 1) return undefined
  return {'aspect-ratio': `${r}`, height: 'auto', 'min-height': '0', width: `min(100%, ${Math.round(TALL_SLOT_H * r)}px)`, 'margin-inline': 'auto'}
}
const KIND_NAME: Record<SongKind, string> = {youtube: 'YouTube', soundcloud: 'SoundCloud', vimeo: 'Vimeo', mixcloud: 'Mixcloud', bandcamp: 'Bandcamp', audio: 'Audio file'}
const KIND_GLYPH: Record<SongKind, string> = {youtube: '▶', vimeo: '▶', soundcloud: '☁', mixcloud: '☁', bandcamp: '♫', audio: '♪'}

const songName = (s: Song) => s.title || (s.kind === 'soundcloud' ? decodeURIComponent(s.ref.split('/').filter(Boolean).slice(-1)[0] ?? 'SoundCloud track').replace(/-/g, ' ') : `${KIND_NAME[s.kind] ?? 'Song'}`)
const repeatLabel = () => ({off: 'Repeat: off', all: 'Repeat: all songs', one: 'Repeat: this song'})[musicState.repeat]
const playing = () => musicState.status === 'playing' || musicState.status === 'loading'

/*
 * Where the player lives, kept on this device: the header (a strip, with
 * the video in its own window while a song plays), floating (one window,
 * Winamp style: display, buttons, video and playlist together) or docked in
 * the left menu (the same, fitted to the menu's width). Dragged between
 * them by its grip; its grip's menu does the same from the keyboard.
 */
export type MusicPlace = 'header' | 'float' | 'nav'
const PLACE_KEY = 'zenith:music-place'
const AT_KEY = 'zenith:music-at'
const FLOAT_KEY = 'zenith:music-float'
function read<T>(key: string, fallback: T, ok: (v: unknown) => boolean): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    const v = JSON.parse(raw) as unknown
    return ok(v) ? (v as T) : fallback
  } catch {
    return fallback
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* Storage blocked: lasts until reload. */
  }
}
const [place, setPlaceRaw] = createSignal<MusicPlace>(read(PLACE_KEY, 'header', (v) => v === 'header' || v === 'float' || v === 'nav'))
/* Along the header: 0 at the left edge, 1 at the right (where it starts). */
const [headerAt, setHeaderAt] = createSignal<number>(read(AT_KEY, 1, (v) => typeof v === 'number' && v >= 0 && v <= 1))
/* Docked in the left menu: at its top (under Go to) or its bottom (above the links at its foot). */
const NAV_AT_KEY = 'zenith:music-nav-at'
const [navAt, setNavAtRaw] = createSignal<'top' | 'bottom'>(read(NAV_AT_KEY, 'top', (v) => v === 'top' || v === 'bottom'))
const setNavAt = (v: 'top' | 'bottom') => (setNavAtRaw(v), save(NAV_AT_KEY, v), touchSynced('music.navAt'))
const [floatAt, setFloatAt] = createSignal<{x: number; y: number}>(read(FLOAT_KEY, {x: 80, y: 80}, (v) => !!v && typeof (v as {x?: unknown}).x === 'number'))
/* The top bar's playlists drop-down, when it's been sized. */
const PANEL_SIZE_KEY = 'zenith:music-panel-size'
const [panelSize, setPanelSize] = createSignal<{w: number; h: number} | undefined>(
  read(PANEL_SIZE_KEY, undefined, (v) => !!v && typeof (v as {w?: unknown}).w === 'number' && typeof (v as {h?: unknown}).h === 'number'),
)
/* While dragging: where it would land. */
const [dropZone, setDropZone] = createSignal<MusicPlace>()
/* The playlist, open or folded (header: its drop-down; float and nav: under the video). */
const [listOpen, setListOpen] = createSignal(false)

/* Where it shows: on a phone always as the strip above the tab bar (there's no header or left menu to put it in). */
const shownPlace = (): MusicPlace => (phone() ? 'header' : place())
export const musicPlace = shownPlace
export const musicDropZone = dropZone
function setPlace(p: MusicPlace) {
  setPlaceRaw(p)
  save(PLACE_KEY, p)
  touchSynced('music.place')
}
/* Where the player lives follows a Horizon member between devices (the floating window's exact spot stays per device). */
registerSynced('music.place', {read: () => place(), apply: (v) => (v === 'header' || v === 'float' || v === 'nav') && (setPlaceRaw(v), save(PLACE_KEY, v))})
registerSynced('music.headerAt', {read: () => headerAt(), apply: (v) => typeof v === 'number' && v >= 0 && v <= 1 && (setHeaderAt(v), save(AT_KEY, v))})
registerSynced('music.navAt', {read: () => navAt(), apply: (v) => (v === 'top' || v === 'bottom') && (setNavAtRaw(v), save(NAV_AT_KEY, v))})
const keepOnScreen = (x: number, y: number) => ({x: Math.max(4, Math.min(x, innerWidth - 120)), y: Math.max(4, Math.min(y, innerHeight - 60))})

function zoneAt(x: number, y: number): MusicPlace {
  const inside = (sel: string) => {
    const r = document.querySelector(sel)?.getBoundingClientRect()
    return !!r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }
  if (inside('.topbar')) return 'header'
  if (inside('.menu-col')) return 'nav'
  return 'float'
}

/*
 * Dragging the player by its grip. Along the header it slides; anywhere
 * else it becomes the floating window under the pointer; let go over the
 * header or the left menu and it settles there (both light up while it's
 * dragged).
 */
function startPlayerDrag(e: PointerEvent, el: HTMLElement) {
  if (e.button !== 0) return
  const r = el.getBoundingClientRect()
  const off = {x: e.clientX - r.left, y: e.clientY - r.top}
  const sx = e.clientX
  const sy = e.clientY
  let moved = false
  const headerSlide = (x: number) => {
    const bar = document.querySelector('.topbar')?.getBoundingClientRect()
    const w = document.querySelector('.music')?.getBoundingClientRect().width ?? 300
    if (!bar) return
    const room = Math.max(1, bar.width - w - 32)
    setHeaderAt(Math.max(0, Math.min(1, (x - off.x - bar.left - 16) / room)))
  }
  const move = (ev: PointerEvent) => {
    if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return
    if (!moved) {
      moved = true
      document.body.classList.add('music-dragging')
    }
    const zone = zoneAt(ev.clientX, ev.clientY)
    setDropZone(zone)
    if (place() === 'header' && zone === 'header') headerSlide(ev.clientX)
    else {
      /* Off its home: it's the floating window, under the pointer, until let go. */
      if (place() !== 'float') setPlaceRaw('float')
      setFloatAt(keepOnScreen(ev.clientX - Math.min(off.x, 40), ev.clientY - Math.min(off.y, 16)))
    }
  }
  const up = (ev: PointerEvent) => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    document.body.classList.remove('music-dragging')
    setDropZone(undefined)
    if (!moved) return
    suppressNextClick()
    const zone = zoneAt(ev.clientX, ev.clientY)
    if (zone === 'header') {
      setPlace('header')
      headerSlide(ev.clientX)
      save(AT_KEY, headerAt())
      touchSynced('music.headerAt')
    } else {
      /* Into the left menu: its top half docks it at the top, its bottom half at the bottom. */
      if (zone === 'nav') {
        const m = document.querySelector('.menu-col')?.getBoundingClientRect()
        if (m) setNavAt(ev.clientY > m.top + m.height / 2 ? 'bottom' : 'top')
      }
      setPlace(zone)
      save(FLOAT_KEY, floatAt())
    }
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

/* The grip: drag it, or open its menu (keyboard too) to move the player. */
function Grip(props: {wrap: () => HTMLElement | undefined}) {
  const items = (): MenuItem[] => [
    {section: 'Put the player'},
    {label: 'In the header', checked: place() === 'header', radio: true, onSelect: () => setPlace('header')},
    {label: 'In its own window', checked: place() === 'float', radio: true, onSelect: () => setPlace('float')},
    {label: 'At the top of the left menu', checked: place() === 'nav' && navAt() === 'top', radio: true, onSelect: () => (setNavAt('top'), setPlace('nav'))},
    {label: 'At the bottom of the left menu', checked: place() === 'nav' && navAt() === 'bottom', radio: true, onSelect: () => (setNavAt('bottom'), setPlace('nav'))},
    ...(place() === 'header'
      ? (['divider', {label: 'Slide it left', onSelect: () => (setHeaderAt(Math.max(0, headerAt() - 0.1)), (save(AT_KEY, headerAt()), touchSynced('music.headerAt')))}, {label: 'Slide it right', onSelect: () => (setHeaderAt(Math.min(1, headerAt() + 0.1)), (save(AT_KEY, headerAt()), touchSynced('music.headerAt')))}] as MenuItem[])
      : []),
  ]
  return (
    <Menu
      label="Move the music player"
      class="music-grip"
      button={<span aria-hidden="true">⠿</span>}
      items={items()}
      onDragStart={(e) => {
        const w = props.wrap()
        if (w) startPlayerDrag(e, w)
      }}
    />
  )
}

function Controls(props: {mini?: boolean}) {
  const song = currentSong
  const whyId = createUniqueId()
  /* A player Zenith Amp can't start or stop: the button stays (and keeps focus), saying why. */
  const theirPlay = () => (song() && uncontrolled(song()!.kind) ? KIND_NAME[song()!.kind] : undefined)
  return (
    <>
      <button type="button" class="music-btn" aria-label="Previous song" title="Previous" onClick={previous} disabled={!song()}>
        <PrevG />
      </button>
      <button
        type="button"
        class="music-btn music-main"
        aria-label={playing() ? 'Pause' : 'Play'}
        title={theirPlay() ? `Use ${theirPlay()}’s own play button` : playing() ? 'Pause' : 'Play'}
        aria-disabled={theirPlay() ? 'true' : undefined}
        aria-describedby={theirPlay() ? whyId : undefined}
        onClick={() => !theirPlay() && toggle()}
      >
        <Show when={playing()} fallback={<PlayG />}>
          <PauseG />
        </Show>
      </button>
      <span id={whyId} class="sr">
        {theirPlay() ? `Use ${theirPlay()}’s own play button` : ''}
      </span>
      <button type="button" class="music-btn" aria-label="Stop" title="Stop" onClick={() => stop()} disabled={!song()}>
        <StopG />
      </button>
      <button type="button" class="music-btn" aria-label="Next song" title="Next" onClick={next} disabled={!song()}>
        <NextG />
      </button>
      {/* Its name says the setting (off, all, this song); lit while on. */}
      <button type="button" class="music-btn music-repeat" classList={{on: musicState.repeat !== 'off'}} aria-label={repeatLabel()} title={repeatLabel()} onClick={cycleRepeat}>
        <RepeatG />
        <Show when={musicState.repeat === 'one'}>
          <span class="music-one" aria-hidden="true">
            1
          </span>
        </Show>
      </button>
      <Show when={!props.mini}>
        <Volume />
      </Show>
    </>
  )
}

/* Folded down (Settings › Zenith keeps it): only its main buttons, then this to unfold it. */
const mini = () => settings.playerMini
const MiniG = (props: {open: boolean}) => svg(props.open ? 'M7 10l5 5 5-5' : 'M7 14l5-5 5 5')
function MiniToggle() {
  return (
    <button
      type="button"
      class="music-btn music-mini-btn"
      aria-label={mini() ? 'Expand the player' : 'Collapse the player'}
      title={mini() ? 'Expand' : 'Collapse'}
      aria-pressed={mini()}
      onClick={() => {
        if (!mini()) setListOpen(false)
        setSettings('playerMini', !mini())
      }}
    >
      <MiniG open={mini()} />
    </button>
  )
}

/* Mute, and the level: a slider (arrow keys, Page Up and Down, Home and End move it). */
/* Players whose loudness Zenith Amp can't set: their own volume control does it. */
const NO_VOLUME = new Set<SongKind>(['mixcloud', 'bandcamp'])

function Volume() {
  const whyId = createUniqueId()
  /* Silent (muted, or turned right down): the button unmutes, and its name says so. */
  const silent = () => heardVolume() === 0
  const theirs = () => {
    const k = currentSong()?.kind
    return k && NO_VOLUME.has(k) ? KIND_NAME[k] : undefined
  }
  return (
    <span class="music-volume">
      <button
        type="button"
        class="music-btn"
        aria-label={silent() ? 'Unmute' : 'Mute'}
        title={theirs() ? `Use ${theirs()}’s own volume` : silent() ? 'Unmute' : 'Mute'}
        aria-disabled={theirs() ? 'true' : undefined}
        aria-describedby={theirs() ? whyId : undefined}
        onClick={() => !theirs() && toggleMute()}
      >
        <VolumeG level={heardVolume()} />
      </button>
      <input
        type="range"
        class="music-level"
        min="0"
        max="100"
        step="5"
        value={heardVolume()}
        aria-label="Volume"
        aria-valuetext={silent() ? 'Muted' : `${heardVolume()}%`}
        title={theirs() ? `Use ${theirs()}’s own volume` : silent() ? 'Muted' : `Volume ${heardVolume()}%`}
        aria-disabled={theirs() ? 'true' : undefined}
        aria-describedby={theirs() ? whyId : undefined}
        style={{'--level': `${heardVolume()}%`}}
        onInput={(e) => {
          /* Not this player's to set: the slider stays where it was. */
          if (theirs()) e.currentTarget.value = String(heardVolume())
          else setVolume(Number(e.currentTarget.value))
        }}
        onPointerDown={(e) => e.stopPropagation()}
      />
      <span id={whyId} class="sr">
        {theirs() ? `Use ${theirs()}’s own volume` : ''}
      </span>
    </span>
  )
}

/* What's playing, scrolling by as on old players. */
function Display(props: {roll?: number}) {
  const song = currentSong
  return (
    <div class="music-title" title={song() ? songName(song()!) : undefined}>
      <span class="music-title-text" classList={{rolling: !!song() && songName(song()!).length > (props.roll ?? 22)}}>
        {song() ? songName(song()!) : 'No song playing'}
      </span>
    </div>
  )
}

/*
 * The playlists can be taken out of the player into a column of their own
 * (dragged onto one, or "Put in a column"), and put back with "Back to the
 * player". While they're in a column the player's playlists button goes to
 * it. Not on a phone (no columns there).
 */
const playlistsInColumn = () => !phone() && deckSlots().some((x) => x.kind === 'playlists')

function ListToggle(props: {controls: string; ref?: (el: HTMLButtonElement) => void}) {
  return (
    <Show
      when={!playlistsInColumn()}
      fallback={
        <button ref={props.ref} type="button" class="music-btn music-list-btn" aria-label="Playlists, in a column" title="Playlists (in a column)" onClick={() => openInDeck({kind: 'playlists'})}>
          <ListG />
        </button>
      }
    >
      <button ref={props.ref} type="button" class="music-btn music-list-btn" aria-label="Playlists" title="Playlists" aria-expanded={listOpen()} aria-controls={props.controls} onClick={() => setListOpen(!listOpen())}>
        <ListG />
      </button>
    </Show>
  )
}

/* The playlists in a column (taken out of the player), with the way back. */
export function PlaylistsColumn() {
  const id = createUniqueId()
  const back = () => {
    const i = deckSlots().findIndex((x) => x.kind === 'playlists')
    if (i >= 0) closeInDeck(i)
    setListOpen(true)
    announceDeck('Playlists back in the player')
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.music-list-btn')?.focus())
  }
  return (
    <div class="playlists-col">
      <div class="playlists-col-bar">
        <Show when={videoPlaceItems().length}>
          <Menu label="Move the video" class="yt-bar-menu" items={videoPlaceItems()} />
        </Show>
        <button type="button" class="btn" onClick={back}>
          Back to the player
        </button>
      </div>
      <Show when={videoHome() === 'above'}>
        <VideoHomeSlot />
      </Show>
      <MusicPanel id={`${id}-col`} open inline />
      <Show when={videoHome() === 'below'}>
        <VideoHomeSlot />
      </Show>
    </div>
  )
}

/* In the header: the strip, along the header where you put it, with the playlist dropping down. */
export function MusicStrip() {
  /* Zenith Amp starting mutes any video being heard (lib/audio-focus.ts). */
  watchMusicForVideos()
  const id = createUniqueId()
  const [room, setRoom] = createSignal(0)
  let wrap: HTMLDivElement | undefined
  let listBtn: HTMLButtonElement | undefined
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
  const close = (refocus = true) => {
    setListOpen(false)
    if (refocus) listBtn?.focus()
  }
  const onDoc = (e: PointerEvent) => {
    if (!listOpen() || shownPlace() !== 'header') return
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
      classList={{'music-phone': phone(), 'music-is-mini': mini()}}
      style={phone() ? undefined : {left: `${16 + headerAt() * room()}px`}}
      role="group"
      aria-label="Music player"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && listOpen()) {
          e.preventDefault()
          close()
        }
      }}
    >
      <div class="music-strip">
        {/* On a phone it has one place, above the tab bar: nothing to move. */}
        <Show when={!phone()}>
          <Grip wrap={() => wrap} />
        </Show>
        <Controls mini={mini()} />
        <Show when={!mini()}>
          <Display />
          <PhoneVideoButton />
          <ListToggle controls={`${id}-panel`} ref={(el) => (listBtn = el)} />
        </Show>
        <MiniToggle />
      </div>
      <Show when={!playlistsInColumn() && !mini()}>
        <MusicPanel id={`${id}-panel`} open={listOpen()} detachable />
      </Show>
    </div>
  )
}

/*
 * The video's place in the floating and docked players: the video itself
 * stays put in the page (moving it would restart the song) and is drawn
 * over this slot.
 */
const [videoSlot, setVideoSlot] = createSignal<HTMLElement>()

/*
 * The video's other homes, away from the player: a Video column of its own,
 * the Playlists column (above or below the lists), or on a phone a page of
 * its own. It's drawn over that home's slot the same way, so moving it
 * never restarts the song; while the home is out of sight (the column
 * scrolled away, the page left) it plays on unseen, like a background tab.
 */
export type VideoHome = 'player' | 'column' | 'above' | 'below' | 'page'
const WITH_LISTS_KEY = 'zenith:video-with-playlists'
const [withLists, setWithListsRaw] = createSignal<'above' | 'below' | undefined>(read(WITH_LISTS_KEY, undefined, (v) => v === 'above' || v === 'below'))
const setWithLists = (v: 'above' | 'below' | undefined) => (setWithListsRaw(v), save(WITH_LISTS_KEY, v ?? null))
/* On a phone: the video lives on its page (`onPage`), and that page is in view (`pageShown`). */
const [onPage, setOnPage] = createSignal(false)
const [pageShown, setPageShown] = createSignal(false)
export const videoPageShown = () => phone() && onPage() && pageShown()
const [homeSlot, setHomeSlot] = createSignal<HTMLElement>()
const homeSlotRef = (el: HTMLElement) => {
  setHomeSlot(el)
  onCleanup(() => homeSlot() === el && setHomeSlot(undefined))
}
const videoColumnAt = () => deckSlots().findIndex((x) => x.kind === 'video')
export const videoHome = (): VideoHome => {
  if (phone()) return onPage() ? 'page' : 'player'
  if (videoColumnAt() >= 0) return 'column'
  if (playlistsInColumn() && withLists()) return withLists()!
  return 'player'
}
const hasPicture = () => {
  const s = currentSong()
  return !!s && s.kind !== 'audio'
}

/* Video page (phone): shown as a step Back undoes; going anywhere else sets it aside. */
function showVideoPage() {
  if (pageShown()) return
  setOnPage(true)
  setPageShown(true)
  phoneOverShown(
    () => setPageShown(false),
    () => onPage() && setPageShown(true),
  )
  requestAnimationFrame(() => document.querySelector<HTMLElement>('.phone-video h2')?.focus())
}
function videoToWindow() {
  const i = videoColumnAt()
  if (i >= 0) closeInDeck(i)
  setWithLists(undefined)
  if (onPage()) {
    const wasShown = pageShown()
    setOnPage(false)
    setPageShown(false)
    if (wasShown) phoneBack()
  }
  announceDeck('Video back in the player')
}
function videoToColumn() {
  setWithLists(undefined)
  openInDeck({kind: 'video'})
}
function videoWithLists(at: 'above' | 'below') {
  const i = videoColumnAt()
  if (i >= 0) closeInDeck(i)
  setWithLists(at)
  announceDeck(`Video ${at} the playlists`)
}
/* The ways to move the video, for the menus that offer them. */
function videoPlaceItems(): MenuItem[] {
  if (!hasPicture()) return []
  const home = videoHome()
  const items: MenuItem[] = []
  if (phone()) {
    items.push(home === 'page' ? {label: 'Back to the small window', onSelect: videoToWindow} : {label: 'Open the video as a page', onSelect: showVideoPage})
    return items
  }
  if (home !== 'column') items.push({label: 'Put the video in a column', onSelect: videoToColumn})
  if (playlistsInColumn()) {
    if (home !== 'above') items.push({label: 'Put the video above the playlists', onSelect: () => videoWithLists('above')})
    if (home !== 'below') items.push({label: 'Put the video below the playlists', onSelect: () => videoWithLists('below')})
  }
  if (home !== 'player') items.push({label: 'Put the video back in the player', onSelect: videoToWindow})
  return items
}

/* The slot a home draws the video over, in the video's shape. */
function VideoHomeSlot(props: {class?: string}) {
  return (
    <Show when={hasPicture()} fallback={<p class="muted video-home-idle">{currentSong() ? 'This song has no picture.' : 'No song playing'}</p>}>
      <div class={`video-home-slot ${props.class ?? ''}`} style={slotStyle(currentSong())} ref={homeSlotRef} />
    </Show>
  )
}

/* The video in a column of its own (computer). */
export function VideoColumn() {
  return (
    <div class="video-col">
      <div class="playlists-col-bar">
        <Show when={playlistsInColumn()}>
          <Menu label="Move the video" class="yt-bar-menu" items={videoPlaceItems()} />
        </Show>
        <button type="button" class="btn" onClick={videoToWindow}>
          Back to the player
        </button>
      </div>
      <VideoHomeSlot />
    </div>
  )
}

/* The video's page (phone): over every tab; left for anywhere else, it plays on unseen. */
export function VideoPage() {
  /* Going anywhere else sets the page aside; stopping the music closes it. */
  onCleanup(onPhoneLeave(() => setPageShown(false)))
  createEffect(
    on(
      () => !!currentSong(),
      (has) => {
        if (!has && onPage()) {
          setOnPage(false)
          setPageShown(false)
        }
      },
    ),
  )
  return (
    <Show when={onPage() && currentSong()}>
      <section class="phone-video" hidden={!pageShown()} aria-labelledby="phone-video-title">
        <div class="phone-video-bar">
          <button type="button" class="btn icon-btn" aria-label="Back" onClick={() => phoneBack()}>
            <span aria-hidden="true">‹</span>
          </button>
          <h2 id="phone-video-title" tabIndex={-1}>
            Now playing
          </h2>
          <button type="button" class="btn" onClick={videoToWindow}>
            Small window
          </button>
        </div>
        <VideoHomeSlot />
        <p class="muted phone-video-note">It keeps playing wherever you go. The video button on Zenith Amp brings you back here.</p>
      </section>
    </Show>
  )
}

/* Zenith Amp's video button on a phone: to the video's page (opening it there the first time). */
function PhoneVideoButton() {
  return (
    <Show when={phone() && hasPicture()}>
      <button type="button" class="music-btn" aria-label="Show the video" aria-pressed={videoPageShown()} title="Video" onClick={() => (videoPageShown() ? phoneBack() : showVideoPage())}>
        <span aria-hidden="true">▣</span>
      </button>
    </Show>
  )
}

/* Floating and docked: everything in one player. `nav`: fitted to the left menu. */
function AllInOne(props: {nav?: boolean}) {
  const id = createUniqueId()
  let wrap: HTMLElement | undefined
  let listBtn: HTMLButtonElement | undefined
  return (
    <section
      ref={(el) => (wrap = el)}
      class="music-amp"
      classList={{'music-amp-nav': !!props.nav, 'music-amp-float': !props.nav, 'music-amp-bottom': !!props.nav && navAt() === 'bottom', 'music-amp-is-mini': mini()}}
      aria-label="Music player"
      onKeyDown={(e) => {
        /* Escape folds the playlist away, as in the header's. */
        if (e.key === 'Escape' && listOpen()) {
          e.preventDefault()
          setListOpen(false)
          listBtn?.focus()
        }
      }}
      style={props.nav ? undefined : {left: `${floatAt().x}px`, top: `${floatAt().y}px`}}
    >
      <Show
        when={!mini()}
        fallback={
          <div class="music-amp-bar music-amp-mini">
            <Grip wrap={() => wrap} />
            {/* The grip at the left edge; these centred in the room left. */}
            <div class="music-amp-mini-controls">
              <Controls mini />
              <MiniToggle />
            </div>
          </div>
        }
      >
        <div class="music-amp-bar">
          <Grip wrap={() => wrap} />
          <span class="music-amp-name" aria-hidden="true">
            ♫ Zenith Amp
          </span>
          <Show when={videoPlaceItems().length}>
            <Menu label="Move the video" class="yt-bar-menu" items={videoPlaceItems()} />
          </Show>
          <ListToggle controls={`${id}-list`} ref={(el) => (listBtn = el)} />
          <MiniToggle />
        </div>
        <Display roll={props.nav ? 18 : 30} />
        <div class="music-amp-controls">
          <Controls />
        </div>
      </Show>
      <div
        class="music-amp-video"
        classList={{'audio-only': currentSong()?.kind === 'audio' || videoHome() !== 'player', 'mini-hidden': mini() && !(hasPicture() && playing() && videoHome() === 'player')}}
        style={slotStyle(currentSong())}
        ref={(el) => (setVideoSlot(el), onCleanup(() => videoSlot() === el && setVideoSlot(undefined)))}
      >
        <Show when={!currentSong()}>
          <span class="music-amp-idle">No song playing</span>
        </Show>
      </div>
      <Show when={listOpen() && !mini()}>
        <Show when={!playlistsInColumn()}>
          <MusicPanel id={`${id}-list`} open inline />
        </Show>
      </Show>
    </section>
  )
}

/* The floating player (Shell mounts it; it shows when that's where the player lives). */
export function MusicWindow() {
  return (
    <Show when={shownPlace() === 'float'}>
      <AllInOne />
    </Show>
  )
}

/* Docked in the left menu, at the spot (`at`) it was put. */
export function MusicDock(props: {at: 'top' | 'bottom'}) {
  return (
    <Show when={shownPlace() === 'nav' && navAt() === props.at}>
      <AllInOne nav />
    </Show>
  )
}

/* While dragging, the header and the left menu light up as places to drop it. */
export function MusicDropHints() {
  return (
    <Show when={dropZone()}>
      <style>{`.topbar { outline: 2px dashed ${dropZone() === 'header' ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 40%, transparent)'}; outline-offset: -4px; } .menu-col { outline: 2px dashed ${dropZone() === 'nav' ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 40%, transparent)'}; outline-offset: -4px; }`}</style>
    </Show>
  )
}

function MusicPanel(props: {id: string; open: boolean; inline?: boolean; detachable?: boolean}) {
  const id = createUniqueId()
  /*
   * The top bar's drop-down can be sized (long song names): by its corner
   * on the side away from where it hangs, or the arrow keys on that corner.
   * Remembered on this device.
   */
  let panelEl: HTMLElement | undefined
  const resizable = () => !props.inline && !phone()
  /* It hangs from the strip's right end, except on narrower windows (the stylesheet's 1040px), where it hangs from the left. */
  const anchoredRight = () => !window.matchMedia?.('(max-width: 1040px)').matches
  const clampSize = (w: number, h: number) => ({w: Math.round(Math.max(300, Math.min(w, innerWidth - 24))), h: Math.round(Math.max(200, Math.min(h, innerHeight - 90)))})
  const setSize = (w: number, h: number) => {
    const next = clampSize(w, h)
    setPanelSize(next)
    save(PANEL_SIZE_KEY, next)
  }
  const startPanelSize = (e: PointerEvent) => {
    if (e.button !== 0 || !panelEl) return
    e.preventDefault()
    const r = panelEl.getBoundingClientRect()
    const right = anchoredRight()
    const sx = e.clientX
    const sy = e.clientY
    const move = (ev: PointerEvent) => setSize(r.width + (right ? sx - ev.clientX : ev.clientX - sx), r.height + ev.clientY - sy)
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      document.body.classList.remove('music-dragging')
    }
    document.body.classList.add('music-dragging')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  const keyPanelSize = (e: KeyboardEvent) => {
    if (!panelEl) return
    const step = e.shiftKey ? 80 : 30
    const right = anchoredRight()
    const d = ({ArrowLeft: [right ? step : -step, 0], ArrowRight: [right ? -step : step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]} as Record<string, [number, number]>)[e.key]
    if (!d) return
    e.preventDefault()
    e.stopPropagation()
    const r = panelEl.getBoundingClientRect()
    setSize(r.width + d[0], r.height + d[1])
  }
  const [url, setUrl] = createSignal('')
  const [error, setError] = createSignal<string>()
  const [note, setNote] = createSignal<string>()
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
    setNote(undefined)
    const r = await addSong(l.id, url())
    setAdding(false)
    setError(r.error)
    setNote(r.note)
    if (!r.error) setUrl('')
  }
  return (
    <section
      id={props.id}
      class="music-panel"
      classList={{open: props.open, inline: !!props.inline, sized: resizable() && !!panelSize()}}
      aria-label="Playlists"
      inert={!props.open}
      ref={panelEl}
      style={resizable() && panelSize() ? {width: `${panelSize()!.w}px`, 'max-height': 'none', height: `${panelSize()!.h}px`} : undefined}
    >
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
          <button type="button" class="music-btn" aria-label={`Delete the list ${list()!.name}`} title="Delete this list" onClick={() => {
            /* The list goes: focus moves to the list picker. */
            removeList(list()!.id)
            focusAfter(`#${CSS.escape(`${id}-list`)}`)
          }}>
            <TrashIcon />
          </button>
        </Show>
        {/* Take the playlists out into a column: drag this onto one, or press it for the first empty one. */}
        <Show when={props.detachable && !phone()}>
          <button
            type="button"
            class="music-btn music-detach"
            data-drag
            aria-label="Put the playlists in a column (or drag onto one)"
            title="Drag onto a column, or press to put in one"
            onPointerDown={(e) => startDrag(e, {content: {kind: 'playlists'}}, 'Playlists')}
            onClick={() => {
              if (consumeDragClick()) return setListOpen(false)
              setListOpen(false)
              openInDeck({kind: 'playlists'})
            }}
          >
            <span aria-hidden="true">⧉</span>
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
            <Show when={l().songs.length} fallback={<p class="muted music-empty">No songs yet. Paste a link below: YouTube, YouTube Music, SoundCloud, Mixcloud, Vimeo, an Internet Archive item or an audio file, for a song or a whole playlist. For Bandcamp, paste its embed code.</p>}>
              <ol class="music-songs" aria-label={`Songs in ${l().name}`}>
                <For each={l().songs}>
                  {(s, i) => {
                    const isCurrent = () => musicState.current?.songId === s.id
                    /* Moved: focus stays on its arrow, or the other one once it reaches the end. */
                    const move = (by: -1 | 1) => {
                      moveSong(l().id, s.id, by)
                      const row = () => document.querySelector(`[data-song-id="${CSS.escape(s.id)}"]`)
                      const same = by < 0 ? 'up' : 'down'
                      const other = by < 0 ? 'down' : 'up'
                      focusAfter([() => row()?.querySelector(`[data-dir="${same}"]`), () => row()?.querySelector(`[data-dir="${other}"]`), () => row()?.querySelector('.music-song-play')])
                    }
                    return (
                      <li class="music-song" classList={{current: isCurrent()}} data-song-id={s.id}>
                        <button
                          type="button"
                          class="music-song-play"
                          aria-current={isCurrent() ? 'true' : undefined}
                          onClick={() => (isCurrent() ? toggle() : playSong(l().id, s.id))}
                        >
                          <span class="music-song-kind" aria-hidden="true" title={KIND_NAME[s.kind]}>
                            {KIND_GLYPH[s.kind] ?? '♪'}
                          </span>
                          <span class="music-song-name" title={songName(s)}>
                            {songName(s)}
                          </span>
                          <span class="sr">, {KIND_NAME[s.kind]}</span>
                          <span class="sr">{isCurrent() ? (musicState.status === 'playing' ? ', playing' : ', paused') : ''}</span>
                        </button>
                        <Show when={l().owner.kind === 'me'}>
                          <Show when={sharingOn()}>
                            <label class="music-share" title="Plays for others too (your profile songs)">
                              <input type="checkbox" checked={s.shared} onChange={(e) => setShared(l().id, s.id, e.currentTarget.checked)} />
                              <span class="sr">Plays for others too: {songName(s)}</span>
                            </label>
                          </Show>
                          <button type="button" class="ep-icon-btn" data-dir="up" disabled={i() === 0} aria-label={`Move ${songName(s)} up`} onClick={() => move(-1)}>
                            <ArrowUpIcon />
                          </button>
                          <button type="button" class="ep-icon-btn" data-dir="down" disabled={i() === l().songs.length - 1} aria-label={`Move ${songName(s)} down`} onClick={() => move(1)}>
                            <ArrowDownIcon />
                          </button>
                          <button type="button" class="ep-icon-btn" aria-label={`Remove ${songName(s)}`}
                            onClick={(e) => {
                              /* The row goes: focus moves to the next song (or the one before), else the list picker. */
                              const near = neighbourOf(e.currentTarget.closest('li'), '.music-song-play')
                              removeSong(l().id, s.id)
                              focusAfter([near, `#${CSS.escape(`${id}-list`)}`])
                            }}
                          >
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
                  Song or playlist link
                </label>
                <input
                  id={`${id}-url`}
                  class="input"
                  type="text"
                  inputmode="url"
                  autocomplete="off"
                  placeholder="Paste a song or playlist link, or an embed code"
                  value={url()}
                  aria-invalid={!!error()}
                  aria-describedby={error() ? `${id}-err` : undefined}
                  onInput={(e) => {
                    setUrl(e.currentTarget.value)
                    setError(undefined)
                    setNote(undefined)
                  }}
                />
                {/* Unavailable (nothing pasted, or adding): it keeps focus and does nothing. */}
                <button type="submit" class="btn" aria-disabled={!url().trim() || adding() ? 'true' : undefined} aria-busy={adding()}>
                  {adding() ? 'Adding…' : 'Add'}
                </button>
              </form>
              <Show when={error()}>
                <p id={`${id}-err`} class="ep-warn" role="alert">
                  {error()}
                </p>
              </Show>
              <p class="music-hint music-note" role="status">
                {note() ?? ''}
              </p>
              <Show when={sharingOn()}>
                <p class="music-hint">Ticked songs play for others on your profile.</p>
              </Show>
            </Show>
          </>
        )}
      </Show>
      {/* The drop-down under the top bar's player: a corner to size it by (drag, or arrow keys). */}
      <Show when={resizable()}>
        <button
          type="button"
          class="music-panel-size"
          aria-label="Resize the playlists (arrow keys)"
          title="Drag to resize"
          onPointerDown={startPanelSize}
          onKeyDown={keyPanelSize}
        >
          <span aria-hidden="true">◢</span>
        </button>
      </Show>
    </section>
  )
}

/*
 * The playing song's own window, mounted once for the whole app so music
 * carries on wherever you go. One engine per song: YouTube through
 * Zenith's own player page, SoundCloud through its widget.
 */
export function MusicStage() {
  const song = currentSong
  /*
   * A new song is said aloud at every width, where the title isn't shown
   * too (WCAG 4.1.3). A moment after it starts, so the name its player
   * reports is said once, not the stand-in name first.
   */
  let sayTimer = 0
  createEffect(
    on(
      () => song()?.id,
      (id) => {
        clearTimeout(sayTimer)
        if (!id) return
        sayTimer = window.setTimeout(() => {
          const s = song()
          if (s && s.id === id) announceDeck(`Now playing: ${songName(s)}`)
        }, 1500)
      },
      {defer: true},
    ),
  )
  onCleanup(() => clearTimeout(sayTimer))
  /*
   * In the header the video has a small window of its own: moved by its
   * bar, never smaller than YouTube allows its player to be (200 high,
   * inside its 2px border), in sight whenever a song plays and out of the
   * way while paused or stopped (still loaded, so play picks up at once).
   * Floating or docked, it's drawn over the player's video slot instead.
   * Either way it's the same element, so a move never restarts the song.
   */
  const fixed = () => fixedHeight(song()?.kind)
  /* The picture's height inside the window's 2px border. */
  /*
   * On a phone the window is as small as the players allow: a 204 square
   * (YouTube's 200 by 200 inside the border; the video letterboxed in it),
   * or the full width for Mixcloud's and Bandcamp's short players.
   */
  const phoneWide = () => Math.min(HEADER_WINDOW_W, innerWidth - 16)
  const PHONE_SQUARE = 204
  const shape = () =>
    fixed()
      ? (phone() ? phoneWide() : HEADER_WINDOW_W) / (fixed()! + 4)
      : phone()
        ? 1
        : song()?.kind === 'soundcloud'
          ? 16 / 9
          : videoRatio(song())
  /* YouTube's player needs 200 by 200: a tall video's window is never under 200 wide either. */
  const ctl = createPopOut(
    shape,
    () => (fixed() ? fixed()! + 4 : Math.max(204, Math.ceil(204 / shape()))),
    () => (phone() ? (fixed() ? phoneWide() : PHONE_SQUARE) : undefined),
  )
  /* Each song's shape looked up as it starts (and the next one's, ready for it). */
  createEffect(() => {
    lookUpShape(song())
    const list = currentList()
    const at = list?.songs.findIndex((x) => x.id === song()?.id) ?? -1
    if (list && at >= 0) lookUpShape(list.songs[at + 1])
  })
  /* A song of another shape: the window takes it at once, keeping its bottom-right corner. */
  createEffect(
    on(shape, (r) => {
      const b = ctl.box()
      if (!b) return
      const w = phone() ? (fixed() ? phoneWide() : PHONE_SQUARE) : fixed() ? HEADER_WINDOW_W : r >= 1 ? Math.max(b.w, HEADER_WINDOW_W) : Math.round(420 * r)
      const h = Math.round(w / r)
      ctl.set({w, h, x: b.x + b.w - w, y: b.y + b.h - h})
    }, {defer: true}),
  )
  createEffect(
    on(
      () => !!song(),
      (has) => {
        if (has && !ctl.active()) ctl.open()
      },
    ),
  )
  /* In a window of its own: the player's in the header and the video has no other home. */
  const inHeader = () => shownPlace() === 'header' && videoHome() === 'player'
  /* Over the slot: followed each frame while it's there (the slot moves with its window, the menu's width, or its column's scrolling). */
  const target = () => (videoHome() === 'player' ? videoSlot() : homeSlot())
  const [over, setOver] = createSignal<{x: number; y: number; w: number; h: number; clip?: string}>()
  /*
   * What hides part of the slot: the boxes around it that clip their
   * contents (its column, the deck's row), found once per slot. The video
   * is cut to what of the slot they show, so a column slid partly away
   * doesn't spill its video over the menu or the next column.
   */
  let clippers: HTMLElement[] = []
  createEffect(() => {
    const el = target()
    clippers = []
    for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p)
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') clippers.push(p)
    }
  })
  let raf = 0
  const follow = () => {
    const el = target()
    const r = el?.getBoundingClientRect()
    if (r && r.width > 0 && r.height > 0) {
      let top = r.top
      let left = r.left
      let right = r.right
      let bottom = r.bottom
      for (const c of clippers) {
        const b = c.getBoundingClientRect()
        top = Math.max(top, b.top)
        left = Math.max(left, b.left)
        right = Math.min(right, b.right)
        bottom = Math.min(bottom, b.bottom)
      }
      const clip =
        top > r.top || left > r.left || right < r.right || bottom < r.bottom
          ? `inset(${Math.max(0, top - r.top)}px ${Math.max(0, r.right - right)}px ${Math.max(0, r.bottom - bottom)}px ${Math.max(0, left - r.left)}px)`
          : undefined
      const o = over()
      if (!o || o.x !== r.left || o.y !== r.top || o.w !== r.width || o.h !== r.height || o.clip !== clip) setOver({x: r.left, y: r.top, w: r.width, h: r.height, clip})
    } else if (over()) setOver(undefined)
    raf = requestAnimationFrame(follow)
  }
  createEffect(() => {
    cancelAnimationFrame(raf)
    if (!inHeader() && song()) raf = requestAnimationFrame(follow)
    else setOver(undefined)
  })
  onCleanup(() => cancelAnimationFrame(raf))
  const audioOnly = () => song()?.kind === 'audio'
  /* Shown while it plays; one Zenith Amp can't drive stays in sight (its own play starts it). An audio file never shows. */
  const resting = () => audioOnly() || (inHeader() && !playing() && !(song() && uncontrolled(song()!.kind)))
  const box = () => {
    if (!inHeader()) {
      const o = over()
      /* Its home out of sight (or none yet): kept playing off screen, as a background tab. */
      return o
        ? {left: `${o.x}px`, top: `${o.y}px`, width: `${o.w}px`, height: `${o.h}px`, ...(o.clip ? {'clip-path': o.clip} : {})}
        : {left: '-10000px', top: '0px', width: '356px', height: '200px'}
    }
    const b = ctl.box()
    return b ? {left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`} : undefined
  }
  const dragBar = (e: PointerEvent) => {
    const start = ctl.box()
    if (e.button !== 0 || !start) return
    e.preventDefault()
    const sx = e.clientX
    const sy = e.clientY
    const move = (ev: PointerEvent) => ctl.set({...start, x: start.x + ev.clientX - sx, y: start.y + ev.clientY - sy})
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      document.body.classList.remove('music-dragging')
    }
    document.body.classList.add('music-dragging')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  const toCorner = (top: boolean, left: boolean) => {
    const b = ctl.box()
    if (b) ctl.set({...b, x: left ? 8 : innerWidth - b.w - 8, y: top ? 8 : innerHeight - b.h - 8})
  }
  const stageCorners = (): MenuItem[] => [
    ...videoPlaceItems(),
    {label: 'Move to the top left', onSelect: () => toCorner(true, true)},
    {label: 'Move to the top right', onSelect: () => toCorner(true, false)},
    {label: 'Move to the bottom left', onSelect: () => toCorner(false, true)},
    {label: 'Move to the bottom right', onSelect: () => toCorner(false, false)},
  ]
  const keyMove = (e: KeyboardEvent) => {
    const b = ctl.box()
    const step = e.shiftKey ? 60 : 20
    const d = ({ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]} as Record<string, [number, number]>)[e.key]
    if (!b || !d) return
    e.preventDefault()
    ctl.set({...b, x: b.x + d[0], y: b.y + d[1]})
  }
  return (
    <Show when={song()} keyed>
      {(s) => (
        <div
          class="music-stage"
          classList={{resting: resting(), 'music-stage-window': inHeader(), 'music-stage-slot': !inHeader(), 'music-stage-home': videoHome() !== 'player'}}
          style={box()}
          role={inHeader() ? 'region' : undefined}
          aria-label={inHeader() ? `Now playing: ${songName(s)}` : undefined}
          aria-hidden={resting() ? 'true' : undefined}
          inert={resting()}
        >
          <Show when={inHeader()}>
            <div class="music-stage-head">
              <button type="button" class="music-stage-bar" aria-label="Move the video window (arrow keys)" title="Drag to move" onPointerDown={dragBar} onKeyDown={keyMove}>
                <span class="music-stage-title">♫ {songName(s)}</span>
              </button>
              {/* Moving it without dragging (WCAG 2.5.7): to a corner. */}
              <Menu label="Move the video window" class="yt-bar-menu" items={stageCorners()} />
            </div>
          </Show>
          <div class="music-stage-video">
            <Switch>
              <Match when={s.kind === 'youtube'}>
                <YouTubeEngine song={s} />
              </Match>
              <Match when={s.kind === 'soundcloud'}>
                <SoundCloudEngine song={s} />
              </Match>
              <Match when={s.kind === 'vimeo'}>
                <VimeoEngine song={s} />
              </Match>
              <Match when={s.kind === 'mixcloud'}>
                <MixcloudEngine song={s} />
              </Match>
              <Match when={s.kind === 'bandcamp'}>
                <BandcampEngine song={s} />
              </Match>
              <Match when={s.kind === 'audio'}>
                <AudioEngine song={s} />
              </Match>
            </Switch>
            {/*
             * On a phone the window is for listening: the whole of it moves
             * it (Zenith Amp's buttons play and pause), not only its bar.
             * Not over a player Amp can't drive (Bandcamp: its own play is
             * needed). The bar's still the keyboard's way to move it.
             */}
            <Show when={inHeader() && phone() && !uncontrolled(s.kind)}>
              <div class="music-stage-grab" aria-hidden="true" onPointerDown={dragBar} />
            </Show>
          </div>
        </div>
      )}
    </Show>
  )
}

function YouTubeEngine(props: {song: Song}) {
  let frame: HTMLIFrameElement | undefined
  const send = (cmd: string, arg?: number) => frame?.contentWindow?.postMessage({hz: 'yt', cmd, arg}, location.origin)
  let levelSent = false
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return
    const m = e.data as {hz?: string; state?: number; title?: string}
    if (m?.hz !== 'yt') return
    if (m.title) noteTitle(props.song.id, m.title)
    /* Its first report means it's ready to take the volume. */
    if (!levelSent) {
      levelSent = true
      send('volume', heardVolume())
      if (heardVolume() === 0) send('mute')
    }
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
  setMusicEngine({
    play: () => send('play'),
    pause: () => send('pause'),
    restart: () => send('seek', 0),
    volume: (v) => {
      send('volume', v)
      if (v === 0) send('mute')
    },
  })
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
        w.bind(E.READY!, () => {
          w.setVolume(heardVolume())
          w.getCurrentSound((s) => s?.title && noteTitle(props.song.id, s.title))
        })
        w.bind(E.PLAY!, () => setStatus('playing'))
        w.bind(E.PAUSE!, () => musicState.status !== 'paused' && setStatus('paused'))
        w.bind(E.FINISH!, () => ended())
      },
      () => setStatus('paused'),
    )
  })
  setMusicEngine({play: () => widget?.play(), pause: () => widget?.pause(), restart: () => widget?.seekTo(0), volume: (v) => widget?.setVolume(v)})
  onCleanup(() => setMusicEngine(undefined))
  return <iframe ref={frame} class="music-iframe" title={`SoundCloud player: ${songName(props.song)}`} src={src} allow="autoplay; encrypted-media" />
}


/* A site's player script, loaded once when first needed. */
const scripts = new Map<string, Promise<void>>()
function loadScript(src: string): Promise<void> {
  let p = scripts.get(src)
  if (!p) {
    p = new Promise<void>((resolve, reject) => {
      const tag = document.createElement('script')
      tag.src = src
      tag.onload = () => resolve()
      tag.onerror = () => {
        scripts.delete(src)
        reject(new Error(`${src} unavailable`))
      }
      document.head.appendChild(tag)
    })
    scripts.set(src, p)
  }
  return p
}

/* Vimeo, through its player script. */
type VimeoPlayer = {
  play: () => Promise<void>
  pause: () => Promise<void>
  setCurrentTime: (t: number) => Promise<number>
  setVolume: (v: number) => Promise<number>
  getVideoTitle: () => Promise<string>
  getVideoWidth: () => Promise<number>
  getVideoHeight: () => Promise<number>
  on: (ev: string, f: () => void) => void
  destroy: () => Promise<void>
}
function VimeoEngine(props: {song: Song}) {
  let frame: HTMLIFrameElement | undefined
  let player: VimeoPlayer | undefined
  const [id, key] = props.song.ref.split('?h=')
  const src = `https://player.vimeo.com/video/${id}?${key ? `h=${key}&` : ''}autoplay=1&title=0&byline=0&portrait=0&dnt=1`
  onMount(() => {
    void loadScript('https://player.vimeo.com/api/player.js').then(
      () => {
        const V = (window as unknown as {Vimeo?: {Player: new (el: HTMLIFrameElement) => VimeoPlayer}}).Vimeo
        if (!frame || !V) return
        const p = new V.Player(frame)
        player = p
        void p.setVolume(heardVolume() / 100)
        void p.getVideoTitle().then((t) => noteTitle(props.song.id, t), () => {})
        void Promise.all([p.getVideoWidth(), p.getVideoHeight()]).then(([w, h]) => noteShape(props.song, w, h), () => {})
        p.on('play', () => setStatus('playing'))
        p.on('pause', () => musicState.status !== 'paused' && setStatus('paused'))
        p.on('ended', () => ended())
      },
      () => setStatus('paused'),
    )
  })
  setMusicEngine({
    play: () => void player?.play().catch(() => {}),
    pause: () => void player?.pause().catch(() => {}),
    restart: () => void player?.setCurrentTime(0).catch(() => {}),
    volume: (v) => void player?.setVolume(v / 100).catch(() => {}),
  })
  onCleanup(() => setMusicEngine(undefined))
  return <iframe ref={frame} class="music-iframe" title={`Vimeo player: ${songName(props.song)}`} src={src} allow="autoplay; encrypted-media; picture-in-picture" />
}

/*
 * Mixcloud, through its widget script. Its widget takes play, pause and
 * seek, and says when a show ends; it has no volume of its own to set.
 */
type MixcloudWidget = {
  ready: Promise<void>
  play: () => void
  pause: () => void
  seek: (s: number) => void
  events: Record<'play' | 'pause' | 'ended', {on: (f: () => void) => void}>
}
function MixcloudEngine(props: {song: Song}) {
  let frame: HTMLIFrameElement | undefined
  let widget: MixcloudWidget | undefined
  const src = `https://player-widget.mixcloud.com/widget/iframe/?feed=${encodeURIComponent(props.song.ref)}&hide_cover=1&autoplay=1&hide_artwork=0`
  onMount(() => {
    void loadScript('https://widget.mixcloud.com/media/js/widgetApi.js').then(
      () => {
        const M = (window as unknown as {Mixcloud?: {PlayerWidget: (el: HTMLIFrameElement) => MixcloudWidget}}).Mixcloud
        if (!frame || !M) return
        const w = M.PlayerWidget(frame)
        void w.ready.then(() => {
          widget = w
          w.events.play.on(() => setStatus('playing'))
          w.events.pause.on(() => musicState.status !== 'paused' && setStatus('paused'))
          w.events.ended.on(() => ended())
        })
      },
      () => setStatus('paused'),
    )
  })
  setMusicEngine({play: () => widget?.play(), pause: () => widget?.pause(), restart: () => widget?.seek(0), volume: () => {}})
  onCleanup(() => setMusicEngine(undefined))
  return <iframe ref={frame} class="music-iframe" title={`Mixcloud player: ${songName(props.song)}`} src={src} allow="autoplay; encrypted-media" />
}

/*
 * Bandcamp's own player: shown as it is. It takes no commands and says
 * nothing back, so you press its play; Zenith Amp's next and previous
 * still move along the list.
 */
function BandcampEngine(props: {song: Song}) {
  const src = `https://bandcamp.com/EmbeddedPlayer/${props.song.ref}/size=large/bgcol=333333/linkcol=4ec5ec/tracklist=false/artwork=small/transparent=true/`
  setMusicEngine({play: () => {}, pause: () => {}, restart: () => {}, volume: () => {}})
  onCleanup(() => setMusicEngine(undefined))
  return <iframe class="music-iframe" title={`Bandcamp player: ${songName(props.song)}`} src={src} seamless />
}

/* An audio file, played by the browser itself (no window: Zenith Amp is the whole player). */
function AudioEngine(props: {song: Song}) {
  let el: HTMLAudioElement | undefined
  onMount(() => {
    if (!el) return
    el.volume = heardVolume() / 100
    void el.play().catch(() => setStatus('paused'))
  })
  setMusicEngine({
    play: () => void el?.play().catch(() => setStatus('paused')),
    pause: () => el?.pause(),
    restart: () => {
      if (el) el.currentTime = 0
    },
    volume: (v) => {
      if (el) el.volume = v / 100
    },
  })
  onCleanup(() => {
    el?.pause()
    setMusicEngine(undefined)
  })
  return (
    <audio
      ref={el}
      data-amp=""
      src={props.song.ref}
      preload="auto"
      onPlay={() => setStatus('playing')}
      onPause={() => musicState.status !== 'paused' && !el?.ended && setStatus('paused')}
      onEnded={() => ended()}
      onError={() => setStatus('paused')}
    />
  )
}

/* Re-exported for the Shell. */
export {currentList, play}
