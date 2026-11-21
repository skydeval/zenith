import {A} from '@solidjs/router'
import {createSignal, Match, Show, Switch, type JSX} from 'solid-js'

import {moderateQuoted} from '../lib/moderation'
import {displayName, postPath} from '../lib/paths'
import {safeHref, shortUrl} from '../lib/richtext'
import {ago, now} from '../lib/time'
import type {EmbeddedRecord, EmbedView} from '../types'
import {Avatar} from './Avatar'
import {PlayIcon} from './Icons'
import {Images} from './Images'
import {RichText} from './RichText'

type Of<T extends EmbedView['$type']> = Extract<EmbedView, {$type: T}>

/** Media behind a labelled cover until the reader chooses to show it. */
export function MediaGate(props: {blur: boolean; reasons?: string[]; noOverride?: boolean; children: JSX.Element}) {
  const [shown, setShown] = createSignal(false)
  return (
    <Show when={props.blur && !shown()} fallback={props.children}>
      <div class="media-gate">
        <span>{props.reasons?.length ? `Media hidden: ${props.reasons.join(', ')}` : 'This media has a content label.'}</span>
        <Show when={!props.noOverride}>
          <button
            type="button"
            class="btn"
            onClick={(e) => {
              e.stopPropagation()
              setShown(true)
            }}
          >
            Show media
          </button>
        </Show>
      </div>
    </Show>
  )
}

export function Embed(props: {
  embed: EmbedView
  blurMedia: boolean
  mediaReasons?: string[]
  mediaNoOverride?: boolean
  depth?: number
}) {
  const depth = () => props.depth ?? 0
  return (
    <Switch>
      <Match when={props.embed.$type === 'app.bsky.embed.images#view' && (props.embed as Of<'app.bsky.embed.images#view'>)}>
        {(e) => (
          <MediaGate blur={props.blurMedia} reasons={props.mediaReasons} noOverride={props.mediaNoOverride}>
            <Images images={e().images} />
          </MediaGate>
        )}
      </Match>
      <Match when={props.embed.$type === 'app.bsky.embed.video#view' && (props.embed as Of<'app.bsky.embed.video#view'>)}>
        {(e) => (
          <MediaGate blur={props.blurMedia} reasons={props.mediaReasons} noOverride={props.mediaNoOverride}>
            <div class="video" style={{'aspect-ratio': e().aspectRatio ? `${e().aspectRatio!.width} / ${e().aspectRatio!.height}` : '16 / 9'}}>
              <Show when={e().thumbnail}>{(src) => <img src={src()} alt={e().alt ?? ''} loading="lazy" />}</Show>
              <span class="video-badge">
                <PlayIcon /> Video
              </span>
            </div>
          </MediaGate>
        )}
      </Match>
      <Match when={props.embed.$type === 'app.bsky.embed.external#view' && (props.embed as Of<'app.bsky.embed.external#view'>)}>
        {(e) => (
          <Show when={safeHref(e().external.uri)}>
            {(href) => (
              <a class="external" href={href()} target="_blank" rel="noopener noreferrer nofollow" onClick={(ev) => ev.stopPropagation()}>
                <Show when={e().external.thumb && !props.blurMedia}>
                  <img src={e().external.thumb} alt="" loading="lazy" />
                </Show>
                <span class="external-body">
                  <span class="external-host">{shortUrl(e().external.uri)}</span>
                  <Show when={e().external.title}>
                    <span class="external-title">{e().external.title}</span>
                  </Show>
                  <Show when={e().external.description}>
                    <span class="external-desc">{e().external.description}</span>
                  </Show>
                </span>
              </a>
            )}
          </Show>
        )}
      </Match>
      <Match when={props.embed.$type === 'app.bsky.embed.record#view' && (props.embed as Of<'app.bsky.embed.record#view'>)}>
        {(e) => <Quote record={e().record} depth={depth()} />}
      </Match>
      <Match
        when={props.embed.$type === 'app.bsky.embed.recordWithMedia#view' && (props.embed as Of<'app.bsky.embed.recordWithMedia#view'>)}
      >
        {(e) => (
          <>
            <Embed embed={e().media} blurMedia={props.blurMedia} depth={depth()} />
            <Quote record={e().record.record} depth={depth()} />
          </>
        )}
      </Match>
    </Switch>
  )
}

function Quote(props: {record: EmbeddedRecord; depth: number}) {
  type ViewRecord = Extract<EmbeddedRecord, {$type: 'app.bsky.embed.record#viewRecord'}>
  const rec = () => (props.record.$type === 'app.bsky.embed.record#viewRecord' ? (props.record as ViewRecord) : undefined)
  const mod = () => {
    const r = rec()
    return r ? moderateQuoted(r) : undefined
  }
  const unavailable = () => {
    switch (props.record.$type) {
      case 'app.bsky.embed.record#viewBlocked':
        return 'This post is from an account you blocked or that blocked you.'
      case 'app.bsky.embed.record#viewNotFound':
        return 'This post was deleted.'
      case 'app.bsky.embed.record#viewDetached':
        return 'The author removed this quote.'
      default:
        return undefined
    }
  }
  return (
    <Show
      when={rec() && !mod()?.filter && !mod()?.blur && rec()}
      fallback={
        <Show
          when={
            unavailable() ??
            (mod()?.filter || mod()?.blur
              ? `Quoted post hidden${mod()!.reasons.length ? `: ${mod()!.reasons.join(', ')}` : ''}.`
              : undefined)
          }
        >
          {(msg) => <div class="quote quote-missing">{msg()}</div>}
        </Show>
      }
    >
      {(r) => (
        <div class="quote">
          <div class="quote-meta">
            <Avatar profile={r().author} size={18} />
            <b>{displayName(r().author)}</b>
            <span class="handle">@{r().author.handle}</span>
            <span class="dot" aria-hidden="true">
              ·
            </span>
            <time datetime={r().indexedAt}>{ago(r().value.createdAt ?? r().indexedAt, now())}</time>
          </div>
          <RichText text={r().value.text ?? ''} facets={r().value.facets} class="quote-text" />
          <Show when={props.depth < 1 && r().embeds?.[0]}>
            {(inner) => (
              <Embed
                embed={inner()}
                blurMedia={!!mod()?.blurMedia}
                mediaReasons={mod()?.reasons}
                mediaNoOverride={mod()?.noOverride}
                depth={props.depth + 1}
              />
            )}
          </Show>
          <A class="quote-open" href={postPath(r().uri)}>
            Open quoted post by {displayName(r().author)}
          </A>
        </div>
      )}
    </Show>
  )
}
