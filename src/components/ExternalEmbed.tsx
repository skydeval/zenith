import {createMemo, createSignal, Show} from 'solid-js'

import {embedPlayerSources, exemptExternalEmbedSources, externalEmbedLabels, getPlayerAspect, parseEmbedPlayerFromUrl} from '#/lib/strings/embed-player'

import {safeHref, shortUrl} from '../lib/richtext'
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
                <iframe
                  src={params()!.playerUri}
                  title={props.external.title ?? `${externalEmbedLabels[params()!.source]} player`}
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  allowfullscreen
                  referrerpolicy="strict-origin-when-cross-origin"
                />
              </Show>
            </div>
          }
        >
          <video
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
