import {createSignal, onCleanup, onMount, Show} from 'solid-js'

import {directSourceUrl, playsAsDirectSource, videoPreload} from '#/horizon/video/playback'

import {settings} from '../state/settings'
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

  const ratio = () => (props.aspectRatio ? `${props.aspectRatio.width} / ${props.aspectRatio.height}` : '16 / 9')
  return (
    <div class="video" classList={{covered: covered()}} style={{'aspect-ratio': ratio()}} onClick={(e) => e.stopPropagation()}>
      <video
        ref={el}
        controls={started()}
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
      <Show when={error()}>
        <p class="media-error" role="alert">
          {error()}
        </p>
      </Show>
    </div>
  )
}
