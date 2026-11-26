import {A} from '@solidjs/router'
import {createMemo, For, type JSX, Match, Switch} from 'solid-js'
import {Dynamic} from 'solid-js/web'

import {linkRequiresWarning} from '#/lib/strings/url-helpers'

import {BOLD, CODE, ITALIC, markRuns, type Marks, mayHaveMarks, parseMarks, type Run, STRIKE} from '../lib/marks'
import {safeHref, segments} from '../lib/richtext'
import {profilePath} from '../lib/paths'
import {HoverCard} from './HoverCard'
import type {Facet} from '../types'
import {warnBeforeOpening} from './LinkWarning'

/** One run of text in its styles. */
function Styled(props: {run: Run}): JSX.Element {
  const s = () => props.run.style
  let out: JSX.Element = props.run.text
  if (s() & CODE) out = <code class="post-code">{out}</code>
  if (s() & STRIKE) out = <s>{out}</s>
  if (s() & BOLD) out = <strong>{out}</strong>
  if (s() & ITALIC) out = <em>{out}</em>
  return out
}

/**
 * `inline` draws a span inside other text (spoiler parts) instead of a paragraph.
 * `marks`: post text, where *italic*, **bold**, ~~strikethrough~~ and `code` are shown styled.
 */
export function RichText(props: {text: string; facets?: Facet[]; class?: string; inline?: boolean; marks?: boolean}) {
  const read = createMemo(() => {
    const parts = segments(props.text, props.facets)
    const whole = parts.map((p) => p.text).join('')
    let marks: Marks | undefined
    const starts: number[] = []
    let at = 0
    for (const p of parts) {
      starts.push(at)
      at += p.text.length
    }
    if (props.marks && mayHaveMarks(whole)) {
      /* Links, mentions and hashtags hold no markers. */
      const opaque = new Uint8Array(whole.length)
      parts.forEach((p, i) => p.kind !== 'text' && opaque.fill(1, starts[i]!, starts[i]! + p.text.length))
      marks = parseMarks(whole, opaque)
    }
    return {parts: parts.map((p, i) => ({...p, start: starts[i]!})), whole, marks}
  })
  /* A part's text, styled where marked. */
  const shown = (p: {text: string; start: number}): JSX.Element => {
    const {whole, marks} = read()
    if (!marks) return p.text
    return <For each={markRuns(whole, marks, p.start, p.start + p.text.length)}>{(r) => <Styled run={r} />}</For>
  }
  return (
    <Dynamic component={props.inline ? 'span' : 'p'} class={props.inline ? props.class : (props.class ?? 'post-text')}>
      <For each={read().parts}>
        {(s) => (
          <Switch fallback={shown(s)}>
            <Match when={s.kind === 'link' && safeHref((s as {uri: string}).uri)}>
              {(href) => (
                <a
                  href={href()}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  onClick={(e) => {
                    e.stopPropagation()
                    /* Link text that names another site asks first. */
                    if (linkRequiresWarning(href(), s.text)) {
                      e.preventDefault()
                      warnBeforeOpening({href: href(), displayText: s.text})
                    }
                  }}
                >
                  {shown(s)}
                  <span class="sr">, opens in a new tab</span>
                </a>
              )}
            </Match>
            <Match when={s.kind === 'mention' && s}>
              {(m) => (
                <HoverCard actor={(m() as {did: string}).did}>
                  <A class="mention" href={profilePath((m() as {did: string}).did)}>{shown(s)}</A>
                </HoverCard>
              )}
            </Match>
            <Match when={s.kind === 'tag' && s}>
              {(t) => (
                <A class="tag" href={`/hashtag/${encodeURIComponent((t() as {tag: string}).tag)}`} onClick={(e) => e.stopPropagation()}>
                  {shown(s)}
                </A>
              )}
            </Match>
          </Switch>
        )}
      </For>
    </Dynamic>
  )
}
