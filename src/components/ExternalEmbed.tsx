import {createMemo, createSignal, onCleanup, onMount, Show} from 'solid-js'

import {embedPlayerSources, exemptExternalEmbedSources, externalEmbedLabels, getPlayerAspect, parseEmbedPlayerFromUrl} from '#/lib/strings/embed-player'

import {safeHref, shortUrl} from '../lib/richtext'
import {provideContextMenu} from '../state/context-menu'
import {openContextMenu} from './ContextMenuHost'
import {copyText, type MediaApi, MediaControls, saveFile} from './MediaControls'
import type {MenuItem} from './Menu'
import {setSettings, settings} from '../state/settings'
import {Dialog} from './Dialog'
import {PlayIcon} from './Icons'

/*
 * A link card, with the shared media players: YouTube, Twitch, Spotify and
 * the rest play in place once allowed. Nothing loads from the other site
 * until you press play. The first time,
 * you choose: all media players, this source only, or no thanks; the choice
 * is kept in Content and media > External media. GIFs from GIF services
 * play, still when autoplay is off.
 */
type External = {uri: string; title?: string; description?: string; thumb?: string}

export function ExternalEmbed(props: {external: External; blurMedia: boolean}) {
  const params = createMemo(() => parseEmbedPlayerFromUrl(props.external.uri))
  const [playing, setPlaying] = createSignal(false)
  const [asking, setAsking] = createSignal(false)
  const allowed = () => {
    const p = params()
    if (!p) return false
    if (exemptExternalEmbedSources.has(p.source)) return true
    return settings.externalEmbeds[p.source] === 'show'
  }
  const blocked = () => {
    const p = params()
    return !p || (!exemptExternalEmbedSources.has(p.source) && settings.externalEmbeds[p.source] === 'hide')
  }
  const play = (e: Event) => {
    e.stopPropagation()
    if (allowed()) setPlaying(true)
    else setAsking(true)
  }
  const consent = (choice: 'all' | 'one' | 'none') => {
    const p = params()!
    if (choice === 'all') {
      for (const source of embedPlayerSources) setSettings('externalEmbeds', source, 'show')
    } else if (choice === 'one') setSettings('externalEmbeds', p.source, 'show')
    else setSettings('externalEmbeds', p.source, 'hide')
    setAsking(false)
    if (choice !== 'none') setPlaying(true)
  }
  const frameStyle = () => {
    const p = params()!
    const a = getPlayerAspect({type: p.type, hasThumb: !!props.external.thumb, width: 600})
    return a.height ? {height: `${a.height}px`} : {'aspect-ratio': String(a.aspectRatio ?? 16 / 9)}
  }

  const card = (
    <Show when={safeHref(props.external.uri)}>
      {(href) => (
        <a class="external" href={href()} target="_blank" rel="noopener noreferrer nofollow" onClick={(ev) => ev.stopPropagation()}>
          <Show when={props.external.thumb && !props.blurMedia && !params()}>
            <img src={props.external.thumb} alt="" loading="lazy" />
          </Show>
          <span class="external-body">
            <span class="external-host">{shortUrl(props.external.uri)}</span>
            <Show when={props.external.title}>
              <span class="external-title">{props.external.title}</span>
            </Show>
            <Show when={props.external.description && !params()?.hideDetails}>
              <span class="external-desc">{props.external.description}</span>
            </Show>
          </span>
        </a>
      )}
    </Show>
  )

  return (
    <div class="external-wrap">
      <Show when={params() && !blocked() && !props.blurMedia}>
        <Show
          when={params()!.isGif}
          fallback={
            <div class="player" style={frameStyle()}>
              <Show
                when={playing()}
                fallback={
                  <button type="button" class="player-start" onClick={play} style={props.external.thumb ? {'background-image': `url("${props.external.thumb}")`} : {}}>
                    <PlayIcon />
                    <span class="sr">Play {externalEmbedLabels[params()!.source]} media: {props.external.title ?? shortUrl(props.external.uri)}</span>
                  </button>
                }
              >
                <Show
                  when={isOwnYouTube(params()!.playerUri)}
                  fallback={
                    <iframe
                      src={params()!.playerUri}
                      title={props.external.title ?? `${externalEmbedLabels[params()!.source]} player`}
                      allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                      allowfullscreen
                      referrerpolicy="strict-origin-when-cross-origin"
                    />
                  }
                >
                  <YouTubePlayer src={params()!.playerUri} title={props.external.title ?? 'YouTube video'} link={props.external.uri} onClose={() => setPlaying(false)} />
                </Show>
              </Show>
            </div>
          }
        >
          <video
            ref={(el) => onMount(() => onCleanup(provideContextMenu(el, (x, y) => openContextMenu({x, y, from: el, label: 'GIF options', items: gifMenu(el, params()!.playerUri)}))))}
            class="gif"
            src={params()!.playerUri}
            poster={props.external.thumb}
            autoplay={!settings.disableAutoplay}
            loop
            muted
            playsinline
            aria-label={`${props.external.title || props.external.description || 'GIF'}. Press to play or pause.`}
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation()
              const v = e.currentTarget
              if (v.paused) void v.play()
              else v.pause()
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return
              e.preventDefault()
              e.stopPropagation()
              const v = e.currentTarget
              if (v.paused) void v.play()
              else v.pause()
            }}
          />
        </Show>
      </Show>
      {/* A GIF plays in place and is the whole embed: no link card under it. */}
      <Show when={!(params()?.isGif && !blocked() && !props.blurMedia)}>{card}</Show>
      <Dialog
        open={asking()}
        onClose={() => setAsking(false)}
        title="External Media"
        description={`This content is hosted by ${params() ? externalEmbedLabels[params()!.source] : 'another site'}. Do you want to enable external media?`}
      >
        <p class="setting-tip">External media may allow websites to collect information about you and your device. No information is sent or requested until you press the “play” button.</p>
        <div class="dialog-actions">
          <button type="button" class="btn primary" onClick={() => consent('all')}>
            Enable external media
          </button>
          <button type="button" class="btn" onClick={() => consent('one')}>
            Enable {params() ? externalEmbedLabels[params()!.source] : ''} only
          </button>
          <button type="button" class="btn" onClick={() => consent('none')}>
            No thanks
          </button>
        </div>
      </Dialog>
    </div>
  )
}

function gifMenu(v: HTMLVideoElement, src: string): MenuItem[] {
  return [
    {label: v.paused ? 'Play' : 'Pause', onSelect: () => (v.paused ? void v.play() : v.pause())},
    'divider',
    {label: 'Copy GIF link', onSelect: () => copyText(src)},
    {label: 'Save GIF as…', onSelect: () => void saveFile(src, 'gif.mp4')},
  ]
}

/* YouTube plays in Horizon's own wrapper page (public/iframe/youtube.html), which takes Horizon's controls. */
const isOwnYouTube = (uri: string) => {
  try {
    const u = new URL(uri)
    return u.origin === location.origin && u.pathname === '/iframe/youtube.html'
  } catch {
    return false
  }
}

type YtState = {state: number; time: number; duration: number; muted: boolean}

function YouTubePlayer(props: {src: string; title: string; link: string; onClose: () => void}) {
  let frame: HTMLIFrameElement | undefined
  let wrap: HTMLDivElement | undefined
  const [st, setSt] = createSignal<YtState>({state: -1, time: 0, duration: 0, muted: false})
  const [reported, setReported] = createSignal(false)
  /* Only what this player's own page says. */
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== location.origin || !frame || e.source !== frame.contentWindow) return
    const m = e.data as Partial<YtState> & {hz?: string}
    if (m?.hz !== 'yt') return
    setReported(true)
    setSt({state: Number(m.state ?? -1), time: Number(m.time ?? 0), duration: Number(m.duration ?? 0), muted: !!m.muted})
  }
  window.addEventListener('message', onMessage)
  onCleanup(() => window.removeEventListener('message', onMessage))
  const send = (cmd: string, arg?: number) => frame?.contentWindow?.postMessage({hz: 'yt', cmd, arg}, location.origin)
  /* Shown at once; the player's own report follows. */
  const set = (patch: Partial<YtState>) => setSt((s) => ({...s, ...patch}))
  const api: MediaApi = {
    /* Starting, until the player first says otherwise (it may not start, if the browser blocks autoplay). */
    playing: () => (reported() ? st().state === 1 || st().state === 3 : true),
    muted: () => st().muted,
    time: () => st().time,
    duration: () => st().duration,
    play: () => (set({state: 1}), send('play')),
    pause: () => (set({state: 2}), send('pause')),
    stop: () => (set({state: 2, time: 0}), send('stop')),
    setMuted: (m) => (set({muted: m}), send(m ? 'mute' : 'unmute')),
    seek: (s) => {
      const t = Math.max(0, Math.min(s, st().duration || s))
      set({time: t})
      send('seek', t)
    },
  }
  const videoId = () => new URL(props.src).searchParams.get('videoId') ?? ''
  const extra = (): MenuItem[] => [
    {label: 'Copy video link', onSelect: () => copyText(props.link)},
    {label: 'Copy link at current time', hidden: !videoId(), onSelect: () => copyText(`https://youtu.be/${videoId()}?t=${Math.floor(st().time)}`)},
    {label: 'Open on YouTube', onSelect: () => window.open(props.link, '_blank', 'noopener,noreferrer')},
  ]
  return (
    <div class="yt" ref={wrap}>
      <iframe ref={frame} src={props.src} title={props.title} allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" tabIndex={-1} />
      <MediaControls api={api} label={props.title} frame={() => wrap} extra={extra} onClose={props.onClose} />
    </div>
  )
}
