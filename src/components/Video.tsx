import {createSignal, onCleanup, onMount, Show} from 'solid-js'

import {directSourceUrl, playsAsDirectSource, videoPreload} from '#/horizon/video/playback'

import {settings} from '../state/settings'
import {copyText, type MediaApi, MediaControls, saveFile} from './MediaControls'
import {createPopOut, PopOutFrame} from './PopOut'
import type {MenuItem} from './Menu'
import {PlayIcon} from './Icons'

/*
 * A post's video, as the shared web player: HLS through hls.js (natively
 * where the browser plays HLS), and a kryphocron video's MP4 from its
 * author's PDS as the element's own source (horizon/video/playback). It
 * starts muted when it scrolls into view unless autoplay is off in Content
 * and media; captions follow the video's own setting.
 */
type HlsLike = {loadSource(url: string): void; attachMedia(el: HTMLVideoElement): void; destroy(): void; subtitleDisplay: boolean}

export function Video(props: {playlist: string; thumbnail?: string; alt?: string; aspectRatio?: {width: number; height: number}; spoiler?: string}) {
  const [uncovered, setUncovered] = createSignal(false)
  const covered = () => !!props.spoiler && !uncovered()
  let el: HTMLVideoElement | undefined
  let hls: HlsLike | undefined
  const [started, setStarted] = createSignal(false)
  const [error, setError] = createSignal<string>()

  const attach = async () => {
    if (!el || started()) return
    setStarted(true)
    try {
      if (playsAsDirectSource(props.playlist)) {
        el.src = directSourceUrl(props.playlist)
      } else if (el.canPlayType('application/vnd.apple.mpegurl')) {
        el.src = props.playlist
      } else {
        const {default: Hls} = await import('hls.js')
        if (!Hls.isSupported()) throw new Error('This browser can’t play this video.')
        const h = new Hls({capLevelToPlayerSize: true}) as unknown as HlsLike
        h.subtitleDisplay = settings.subtitlesEnabled
        h.loadSource(props.playlist)
        h.attachMedia(el)
        hls = h
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  onMount(() => {
    if (settings.disableAutoplay || !el || props.spoiler) return
    const io = new IntersectionObserver(
      (es) => {
        const visible = es.some((e) => e.isIntersecting && e.intersectionRatio >= 0.6)
        if (visible) {
          void attach().then(() => {
            if (!el) return
            el.muted = true
            void el.play().catch(() => {})
          })
        } else el?.pause()
      },
      {threshold: [0, 0.6]},
    )
    io.observe(el)
    onCleanup(() => io.disconnect())
  })
  onCleanup(() => hls?.destroy())

  /* Horizon's controls, following the element. */
  const [playing, setPlaying] = createSignal(false)
  const [muted, setMuted] = createSignal(false)
  const [time, setTime] = createSignal(0)
  const [duration, setDuration] = createSignal(0)
  const [volume, setVolumeSig] = createSignal(1)
  const [loop, setLoopSig] = createSignal(false)
  const [pip, setPip] = createSignal(false)
  const sync = () => {
    if (!el) return
    setPlaying(!el.paused && !el.ended)
    setMuted(el.muted)
    setVolumeSig(el.volume)
    setLoopSig(el.loop)
    setPip(document.pictureInPictureElement === el)
    setTime(el.currentTime)
    setDuration(Number.isFinite(el.duration) ? el.duration : 0)
  }
  /* Its own shape: from the post, or from the video once it's loaded. */
  const po = createPopOut(() => (props.aspectRatio ? props.aspectRatio.width / props.aspectRatio.height : el && el.videoWidth ? el.videoWidth / el.videoHeight : undefined))
  const api: MediaApi = {
    playing,
    muted,
    time,
    duration,
    play: () => void attach().then(() => void el?.play().catch(() => {})),
    pause: () => el?.pause(),
    stop: () => {
      if (!el) return
      el.pause()
      el.currentTime = 0
    },
    setMuted: (m) => {
      if (el) el.muted = m
    },
    seek: (s) => {
      if (el) el.currentTime = Math.max(0, Math.min(s, el.duration || s))
    },
    volume,
    setVolume: (v) => {
      if (!el) return
      el.volume = v
      el.muted = v === 0
    },
    loop,
    setLoop: (on) => {
      if (!el) return
      el.loop = on
      setLoopSig(on)
    },
    /* Horizon's floating window, inside the tab, as every player has. */
    popOut: {active: () => po.active(), toggle: () => po.toggle()},
    /* The browser's own picture-in-picture: a system window that stays on top of other tabs and apps. */
    pip: document.pictureInPictureEnabled
      ? {
          active: pip,
          toggle: () => {
            if (!el) return
            if (document.pictureInPictureElement === el) void document.exitPictureInPicture().catch(() => {})
            else {
              po.close()
              void el.requestPictureInPicture().catch(() => {})
            }
          },
        }
      : undefined,
  }
  /* A kryphocron video is a plain file that can be saved; a streamed one can't. */
  const extra = (): MenuItem[] =>
    playsAsDirectSource(props.playlist)
      ? [
          {label: 'Copy video link', onSelect: () => copyText(directSourceUrl(props.playlist))},
          {label: 'Save video as…', onSelect: () => void saveFile(directSourceUrl(props.playlist), 'video.mp4')},
        ]
      : []
  let frame: HTMLDivElement | undefined

  const ratio = () => (props.aspectRatio ? `${props.aspectRatio.width} / ${props.aspectRatio.height}` : '16 / 9')
  return (
    <div class="video" classList={{covered: covered()}} style={{'aspect-ratio': ratio()}} onClick={(e) => e.stopPropagation()}>
      <PopOutFrame ctl={po} title={props.alt || 'Video'} class="video-frame" ref={(f) => (frame = f)}>
      <video
        ref={el}
        onPlay={sync}
        onPause={sync}
        onEnded={sync}
        onTimeUpdate={sync}
        onDurationChange={sync}
        onVolumeChange={sync}
        onLoadedMetadata={sync}
        onEnterPictureInPicture={sync}
        onLeavePictureInPicture={sync}
        playsinline
        preload={videoPreload({playlist: props.playlist, thumbnail: props.thumbnail})}
        poster={props.thumbnail}
        aria-label={props.alt || 'Video'}
      />
      <Show when={covered()}>
        <button type="button" class="video-play media-cover" onClick={() => setUncovered(true)}>
          <span class="media-pill">
            {props.spoiler}
            <span class="sr">, click to reveal the video</span>
          </span>
        </button>
      </Show>
      <Show when={!started() && !covered()}>
        <button
          type="button"
          class="video-play"
          onClick={() => {
            void attach().then(() => void el?.play().catch(() => {}))
          }}
        >
          <PlayIcon />
          <span class="sr">Play video{props.alt ? `: ${props.alt}` : ''}</span>
        </button>
      </Show>
      <Show when={started() && !error()}>
        <MediaControls api={api} label={props.alt ? `video: ${props.alt}` : 'video'} frame={() => frame} extra={extra} />
      </Show>
      </PopOutFrame>
      <Show when={error()}>
        <p class="media-error" role="alert">
          {error()}
        </p>
      </Show>
    </div>
  )
}

