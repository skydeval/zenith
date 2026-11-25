import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {createMemo, createSignal, createUniqueId, For, Match, Show, Switch} from 'solid-js'

import {buildSpoilerLayout, rendersSpoilers, type SpoilerPart} from '#/horizon/spoilers/layout'
import {otherAppSpoilerText} from '#/horizon/spoilers/other-apps'

import type {Facet} from '../types'
import {RichText} from './RichText'
import {focusAfter} from '../lib/focus'
import {settings} from '../state/settings'

/*
 * Post text with Horizon spoilers and content warnings
 * SpoilerRichText, on the shared layout (horizon/spoilers/layout):
 * inline spoilers are covers that reveal in place; spoilers that fill whole
 * lines sit in drawers that open and close; a content warning's line shows
 * with its "CW:" prefix. Covers are buttons, so they work by keyboard and
 * say what they hide.
 */
/*
 * A post's facets to draw with: with "Cover ||spoilers|| from other apps"
 * on, a post written in another app (no spoiler facets of its own) gets its
 * ||text|| pairs as spoilers, by the shared strict rule (horizon/spoilers/
 * other-apps: pairs that hug their text, nothing code-like, at most five),
 * so ordinary uses of || stay as they are.
 */
export function postFacets(text: string, facets: Facet[] | undefined): Facet[] | undefined {
  if (!settings.otherAppSpoilers || !text.includes('||')) return facets
  return (otherAppSpoilerText(new RichTextAPI({text, facets: facets as never}))?.facets as Facet[] | undefined) ?? facets
}

export function hasSpoilers(text: string, facets: Facet[] | undefined) {
  return rendersSpoilers(new RichTextAPI({text, facets: facets as never}))
}

export function SpoilerText(props: {text: string; facets?: Facet[]; class?: string; compact?: boolean}) {
  const layout = createMemo(() => buildSpoilerLayout(new RichTextAPI({text: props.text, facets: props.facets as never}), {compact: !!props.compact}))
  const [revealed, setRevealed] = createSignal(new Set<number>(), {equals: false})
  const [open, setOpen] = createSignal(new Set<number>(), {equals: false})
  const reveal = (id: number) => setRevealed((s) => (s.add(id), s))
  const toggle = (id: number) => setOpen((s) => (s.has(id) ? s.delete(id) : s.add(id), s))
  const uid = createUniqueId()
  let root: HTMLDivElement | undefined
  /* Whether the drawer an arrow opens is a content warning (else a spoiler). */
  const drawerIsCw = (id: number) => layout().items.some((it) => it.kind === 'drawer' && (it as {id: number; cw?: boolean}).id === id && !!(it as {cw?: boolean}).cw)

  const Part = (p: {part: SpoilerPart}) => (
    <Switch>
      <Match when={p.part.kind === 'plain' && p.part.cwLine}>
        <span class="cw-line">
          <b>
            CW:<span class="sr"> Content warning:</span>
          </b>{' '}
          <RichText text={p.part.richText.text} facets={p.part.richText.facets as never} inline />
        </span>
      </Match>
      <Match when={p.part.kind === 'plain'}>
        <RichText text={p.part.richText.text} facets={p.part.richText.facets as never} inline />
      </Match>
      <Match when={p.part.kind === 'spoiler' && (p.part as Extract<SpoilerPart, {kind: 'spoiler'}>)}>
        {(s) => (
          <Show
            when={revealed().has(s().id)}
            fallback={
              <button
                type="button"
                class="spoiler-cover"
                classList={{cw: s().cw}}
                aria-label={s().cw ? 'Content warning, click to reveal' : 'Spoiler, click to reveal'}
                onClick={(e) => {
                  e.stopPropagation()
                  reveal(s().id)
                  /* The cover is gone: focus what it hid, so reading carries on from there. */
                  focusAfter(() => root?.querySelector(`[data-spoiler="${s().id}"]`))
                }}
              >
                <span aria-hidden="true">{s().richText.text}</span>
              </button>
            }
          >
            <span class="spoiler-shown" data-spoiler={s().id}>
              <RichText text={s().richText.text} facets={s().richText.facets as never} inline />
            </span>
          </Show>
        )}
      </Match>
    </Switch>
  )

  return (
    <div class={`rich-text spoiler-text ${props.class ?? ''}`} ref={root}>
      <For each={layout().items}>
        {(item) => (
          <Show
            when={item.kind === 'drawer' && item}
            fallback={
              <Show when={item.kind === 'run' && item}>
                {(run) => (
                  <p class="spoiler-run">
                    <For each={run().parts}>{(part) => <Part part={part} />}</For>
                    <Show when={run().arrowFor !== undefined}>
                      <button
                        type="button"
                        class="spoiler-arrow"
                        aria-expanded={open().has(run().arrowFor!)}
                        aria-controls={`${uid}-d${run().arrowFor}`}
                        onClick={(e) => {
                          e.stopPropagation()
                          toggle(run().arrowFor!)
                        }}
                      >
                        <span aria-hidden="true">{open().has(run().arrowFor!) ? '▾' : '▸'}</span>
                        {/* One name; aria-expanded says whether it's open. */}
                        <span class="sr">{drawerIsCw(run().arrowFor!) ? 'Reveal content warning' : 'Reveal spoiler'}</span>
                      </button>
                    </Show>
                    <For each={run().tail}>{(part) => <Part part={part} />}</For>
                  </p>
                )}
              </Show>
            }
          >
            {(drawer) => (
              <div class="spoiler-drawer" classList={{cw: drawer().cw}}>
                <Show when={drawer().label}>
                  <button
                    type="button"
                    class="spoiler-label"
                    aria-expanded={open().has(drawer().id)}
                    aria-controls={`${uid}-d${drawer().id}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      toggle(drawer().id)
                    }}
                  >
                    <span aria-hidden="true">{open().has(drawer().id) ? '▾' : '▸'}</span> {drawer().cw ? 'Content warning' : 'Spoiler'}
                  </button>
                </Show>
                <div id={`${uid}-d${drawer().id}`} hidden={!open().has(drawer().id)} class="spoiler-drawer-body">
                  <For each={drawer().parts}>{(part) => <Part part={part} />}</For>
                </div>
              </div>
            )}
          </Show>
        )}
      </For>
    </div>
  )
}
