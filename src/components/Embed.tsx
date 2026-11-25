import {A} from '@solidjs/router'
import {createMemo, createSignal, createUniqueId, Match, Show, Switch, type JSX} from 'solid-js'

import {mediaItemKeys, mediaSpoilerState} from '#/horizon/media-spoilers/read'

import {moderateQuoted} from '../lib/moderation'
import {displayName, postPath, profilePath, starterPackPath} from '../lib/paths'
import {feedPath} from '../state/saved-feeds'
import {ago, fullDate, now} from '../lib/time'
import type {EmbeddedRecord, EmbedView} from '../types'
import {Avatar} from './Avatar'
import {FronterNames, fronterAvatar, fronterLabel, usePostFronters} from './PostIdentity'
import {ExternalEmbed} from './ExternalEmbed'
import {Images} from './Images'
import {RichText} from './RichText'
import {hasSpoilers, postFacets, SpoilerText} from './SpoilerText'
import {Video} from './Video'
import {mediaFileName} from '../lib/file-name'
import {parseAltFromGIFDescription} from '#/lib/gif-alt-text'

type Of<T extends EmbedView['$type']> = Extract<EmbedView, {$type: T}>
type GalleryView = {
  $type: 'app.bsky.embed.gallery#view'
  items: Array<{$type: string; thumbnail: string; fullsize: string; alt: string; aspectRatio?: {width: number; height: number}}>
}

/*
 * Media behind a labelled cover until the reader chooses to show it. Once
 * shown, the label and its button stay above the media, so it can be
 * hidden again.
 */
export function MediaGate(props: {blur: boolean; reasons?: string[]; noOverride?: boolean; children: JSX.Element}) {
  const [shown, setShown] = createSignal(false)
  const id = createUniqueId()
  return (
    <Show when={props.blur} fallback={props.children}>
      <div class="media-gate" classList={{open: shown()}}>
        <span>{props.reasons?.length ? `Media ${shown() ? 'labelled' : 'hidden'}: ${props.reasons.join(', ')}` : 'This media has a content label.'}</span>
        <Show when={!props.noOverride}>
          <button
            type="button"
            class="btn"
            aria-expanded={shown()}
            aria-controls={id}
            onClick={(e) => {
              e.stopPropagation()
              setShown((v) => !v)
            }}
          >
            {shown() ? 'Hide media' : 'Show media'}
          </button>
        </Show>
      </div>
      <div id={id} hidden={!shown()}>
        <Show when={shown()}>{props.children}</Show>
      </div>
    </Show>
  )
}

export function Embed(props: {
  embed: EmbedView
  /** The post's record, for Horizon's media spoiler flags (and a saved video's name). */
  record?: unknown
  /** Who posted it, for a saved video's name. */
  author?: string
  blurMedia: boolean
  mediaReasons?: string[]
  mediaNoOverride?: boolean
  depth?: number
}) {
  const depth = () => props.depth ?? 0
  return (
    <Switch>
      <Match when={props.embed.$type === 'app.bsky.embed.images#view' && (props.embed as Of<'app.bsky.embed.images#view'>)}>
        {(e) => {
          const spoil = createMemo(() => mediaSpoilerState(props.record, e() as never))
          const keys = () => mediaItemKeys(e() as never)
          const [revealed, setRevealed] = createSignal(new Set<string>(), {equals: false})
          return (
            <MediaGate blur={props.blurMedia} reasons={props.mediaReasons} noOverride={props.mediaNoOverride}>
              <Images
                images={e().images}
                covered={spoil().flags.map((f, i) => f && !revealed().has(keys()[i]!))}
                contentWarning={spoil().contentWarning}
                onReveal={(i) => setRevealed((r) => (r.add(keys()[i]!), r))}
                revealed={spoil().flags.some((f, i) => f && revealed().has(keys()[i]!))}
                onHide={() => setRevealed(new Set<string>())}
              />
            </MediaGate>
          )
        }}
      </Match>
      <Match when={(props.embed.$type as string) === 'app.bsky.embed.gallery#view' && (props.embed as unknown as GalleryView)}>
        {(e) => {
          /* Every gallery is a carousel; only its image items show. */
          const images = () =>
            e()
              .items.filter((it) => it.$type === 'app.bsky.embed.gallery#viewImage')
              .map((it) => ({thumb: it.thumbnail, fullsize: it.fullsize, alt: it.alt, aspectRatio: it.aspectRatio}))
          const spoil = createMemo(() => mediaSpoilerState(props.record, e() as never))
          const keys = () => mediaItemKeys(e() as never)
          const [revealed, setRevealed] = createSignal(new Set<string>(), {equals: false})
          return (
            <MediaGate blur={props.blurMedia} reasons={props.mediaReasons} noOverride={props.mediaNoOverride}>
              <Images
                images={images()}
                carousel
                covered={spoil().flags.map((f, i) => f && !revealed().has(keys()[i]!))}
                contentWarning={spoil().contentWarning}
                onReveal={(i) => setRevealed((r) => (r.add(keys()[i]!), r))}
                revealed={spoil().flags.some((f, i) => f && revealed().has(keys()[i]!))}
                onHide={() => setRevealed(new Set<string>())}
              />
            </MediaGate>
          )
        }}
      </Match>
      <Match when={props.embed.$type === 'app.bsky.embed.video#view' && (props.embed as Of<'app.bsky.embed.video#view'>)}>
        {(e) => (
          <MediaGate blur={props.blurMedia} reasons={props.mediaReasons} noOverride={props.mediaNoOverride}>
            <Video
              playlist={e().playlist}
              thumbnail={e().thumbnail}
              alt={e().alt}
              saveName={mediaFileName({handle: props.author, text: (props.record as {text?: string} | undefined)?.text, alt: e().alt})}
              aspectRatio={e().aspectRatio}
              gif={(e() as {presentation?: string}).presentation === 'gif'}
              spoiler={mediaSpoilerState(props.record, e() as never).flags[0] ? (mediaSpoilerState(props.record, e() as never).contentWarning ? 'Content warning' : 'Spoiler') : undefined}
            />
          </MediaGate>
        )}
      </Match>
      <Match when={props.embed.$type === 'app.bsky.embed.external#view' && (props.embed as Of<'app.bsky.embed.external#view'>)}>
        {(e) => <ExternalEmbed external={e().external} blurMedia={props.blurMedia} saveName={mediaFileName({handle: props.author, text: (props.record as {text?: string} | undefined)?.text, alt: parseAltFromGIFDescription(e().external.description ?? '').alt}, 'gif')} />}
      </Match>
      <Match when={props.embed.$type === 'app.bsky.embed.record#view' && (props.embed as Of<'app.bsky.embed.record#view'>)}>
        {(e) => <Quote record={e().record} depth={depth()} />}
      </Match>
      <Match
        when={props.embed.$type === 'app.bsky.embed.recordWithMedia#view' && (props.embed as Of<'app.bsky.embed.recordWithMedia#view'>)}
      >
        {(e) => (
          <>
            <Embed embed={e().media} record={props.record} author={props.author} blurMedia={props.blurMedia} depth={depth()} />
            <Quote record={e().record.record} depth={depth()} />
          </>
        )}
      </Match>
    </Switch>
  )
}

/*
 * Embedded feeds, lists, starter packs and labelers:
 * a feed or list opens in this client; a labeler opens its profile.
 */
type CardView = {
  $type: string
  uri: string
  displayName?: string
  name?: string
  description?: string
  avatar?: string
  purpose?: string
  likeCount?: number
  creator: {did: string; handle: string; displayName?: string; avatar?: string}
  record?: {name?: string; description?: string}
}

function RecordCard(props: {view: CardView}) {
  const v = () => props.view
  const kind = () => {
    switch (v().$type) {
      case 'app.bsky.feed.defs#generatorView':
        return {label: 'Feed', title: v().displayName ?? 'Feed', href: feedPath('feed', v().uri)}
      case 'app.bsky.graph.defs#listView':
        return {
          label: v().purpose?.endsWith('#modlist') ? 'Moderation list' : 'User list',
          title: v().name ?? 'List',
          href: feedPath('list', v().uri),
        }
      case 'app.bsky.graph.defs#starterPackViewBasic':
        return {label: 'Starter pack', title: v().record?.name ?? 'Starter pack', href: starterPackPath(v().uri)}
      case 'app.bsky.labeler.defs#labelerView':
        return {label: 'Labeler', title: v().creator.displayName || `@${v().creator.handle}`, href: profilePath(v().creator.handle)}
      default:
        return undefined
    }
  }
  return (
    <Show when={kind()}>
      {(k) => {
        const body = (
          <>
            <Avatar profile={{did: v().uri, handle: k().title, avatar: v().avatar ?? (v().$type === 'app.bsky.labeler.defs#labelerView' ? v().creator.avatar : undefined)}} size={36} />
            <span class="record-card-body">
              <b>{k().title}</b>
              <span class="muted">
                {k().label} by @{v().creator.handle}
                {v().likeCount ? ` · Liked by ${v().likeCount}` : ''}
              </span>
              <Show when={v().description ?? v().record?.description}>{(d) => <span class="record-card-desc">{d()}</span>}</Show>
            </span>
          </>
        )
        return (
          <Show when={k().href} fallback={<div class="record-card">{body}</div>}>
            <A class="record-card" href={k().href!} onClick={(e) => e.stopPropagation()}>
              {body}
            </A>
          </Show>
        )
      }}
    </Show>
  )
}

const CARD_TYPES = new Set([
  'app.bsky.feed.defs#generatorView',
  'app.bsky.graph.defs#listView',
  'app.bsky.graph.defs#starterPackViewBasic',
  'app.bsky.labeler.defs#labelerView',
])

function Quote(props: {record: EmbeddedRecord; depth: number}) {
  if (CARD_TYPES.has(props.record.$type)) return <RecordCard view={props.record as unknown as CardView} />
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
          {(msg) => (
            <div class="quote quote-missing" role="group" aria-label="Quoted post">
              {msg()}
            </div>
          )}
        </Show>
      }
    >
      {(r) => {
        /* A quoted post's fronters, as on any post. */
        const fronters = usePostFronters(
          () => r().author.did,
          () => r().value,
        )
        const quoteFacets = () => postFacets(r().value.text ?? '', r().value.facets)
        return (
        <div class="quote" role="group" aria-label={`Quoted post by ${displayName(r().author)}`}>
          <div class="quote-meta">
            <Avatar profile={r().author} size={18} image={fronterAvatar(r().author.did, fronters())} />
            <b>
              <Show when={fronters()} fallback={displayName(r().author)}>
                {(f) => (
                  <>
                    <FronterNames fronters={f()} />
                    <span class="sr">{fronterLabel(f(), r().author)}</span>
                  </>
                )}
              </Show>
            </b>
            <span class="handle">@{r().author.handle}</span>
            <span class="dot" aria-hidden="true">
              ·
            </span>
            <time datetime={r().indexedAt}>
              {ago(r().value.createdAt ?? r().indexedAt, now())}
              <span class="sr">, {fullDate(r().value.createdAt ?? r().indexedAt)}</span>
            </time>
          </div>
          {/* Spoilers in a quoted post are covered too (its own, or ||text|| from another app). */}
          <Show
            when={hasSpoilers(r().value.text ?? '', quoteFacets())}
            fallback={<RichText text={r().value.text ?? ''} facets={r().value.facets} class="quote-text" />}
          >
            <SpoilerText text={r().value.text ?? ''} facets={quoteFacets()} class="quote-text" compact />
          </Show>
          <Show when={props.depth < 1 && r().embeds?.[0]}>
            {(inner) => (
              <Embed
                embed={inner()}
                record={r().value}
                author={r().author.handle}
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
        )
      }}
    </Show>
  )
}
