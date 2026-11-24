import {A} from '@solidjs/router'
import {For, Match, Switch} from 'solid-js'
import {Dynamic} from 'solid-js/web'

import {linkRequiresWarning} from '#/lib/strings/url-helpers'

import {safeHref, segments} from '../lib/richtext'
import {profilePath} from '../lib/paths'
import {HoverCard} from './HoverCard'
import type {Facet} from '../types'
import {warnBeforeOpening} from './LinkWarning'

/** `inline` draws a span inside other text (spoiler parts) instead of a paragraph. */
export function RichText(props: {text: string; facets?: Facet[]; class?: string; inline?: boolean}) {
  const parts = () => segments(props.text, props.facets)
  return (
    <Dynamic component={props.inline ? 'span' : 'p'} class={props.inline ? props.class : (props.class ?? 'post-text')}>
      <For each={parts()}>
        {(s) => (
          <Switch fallback={s.text}>
            <Match when={s.kind === 'link' && safeHref((s as {uri: string}).uri)}>
              {(href) => (
                <a
                  href={href()}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  onClick={(e) => {
                    e.stopPropagation()
                    /* the shared check: link text that names another site asks first. */
                    if (linkRequiresWarning(href(), s.text)) {
                      e.preventDefault()
                      warnBeforeOpening({href: href(), displayText: s.text})
                    }
                  }}
                >
                  {s.text}
                  <span class="sr">, opens in a new tab</span>
                </a>
              )}
            </Match>
            <Match when={s.kind === 'mention' && s}>
              {(m) => (
                <HoverCard actor={(m() as {did: string}).did}>
                  <A class="mention" href={profilePath((m() as {did: string}).did)}>{s.text}</A>
                </HoverCard>
              )}
            </Match>
            <Match when={s.kind === 'tag' && s}>
              {(t) => (
                <A class="tag" href={`/hashtag/${encodeURIComponent((t() as {tag: string}).tag)}`} onClick={(e) => e.stopPropagation()}>
                  {s.text}
                </A>
              )}
            </Match>
          </Switch>
        )}
      </For>
    </Dynamic>
  )
}
