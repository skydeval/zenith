import {useParams} from '@solidjs/router'
import {createEffect, createResource, For, Match, onMount, Show, Switch} from 'solid-js'

import {fetchPrivateThreadV2} from '#/horizon/private/thread/fetch'
import {PP_COLLECTION} from '#/horizon/private/uri'

import {LocalReplies} from '../components/LocalReplies'
import {PostCard} from '../components/PostCard'
import {displayName} from '../lib/paths'
import type {PostView} from '../types'
import {useScrollRoot} from '../state/scroll-root'

/*
 * A kryphocron thread, read through the shared thread fetch. It answers in
 * getPostThreadV2's flat shape: parents with negative depths, the opened post
 * at 0, then replies depth-first.
 */
const BELOW = 6
const MAX_INDENT = 5

type V2Item = {uri: string; depth: number; value: {$type: string; post?: PostView}}

function isPost(item: V2Item): item is V2Item & {value: {post: PostView}} {
  return item.value.$type.endsWith('#threadItemPost') && !!item.value.post
}

function Unavailable(props: {item: V2Item}) {
  const text = () => {
    const t = props.item.value.$type
    if (t.endsWith('#threadItemBlocked')) return 'Post from an account you blocked or that blocked you.'
    if (t.endsWith('#threadItemNoUnauthenticated')) return 'This post is only shown to signed-in readers.'
    return 'This post was deleted or is not available to you.'
  }
  return <div class="post post-hidden">{text()}</div>
}

/** `uri`: the post to show, when it's in a column rather than at the address. */
export function KryphocronThread(props: {uri?: string}) {
  const params = useParams<{actor: string; rkey: string}>()
  const anchor = () => props.uri ?? `at://${decodeURIComponent(params.actor)}/${PP_COLLECTION}/${decodeURIComponent(params.rkey)}`
  const [thread] = createResource(anchor, (a) => fetchPrivateThreadV2(a, {below: BELOW}))
  const items = () => (thread.error ? [] : ((thread()?.thread ?? []) as unknown as V2Item[]))
  const main = () => items().find((i) => i.depth === 0)
  let focus: HTMLDivElement | undefined

  const scroll = useScrollRoot()
  onMount(() => scroll.scrollTo(0))

  createEffect(() => {
    const m = main()
    if (!m || !isPost(m)) return
    if (!props.uri) document.title = `${displayName(m.value.post.author)}: “${m.value.post.record.text.slice(0, 40)}” · Horizon`
    if (items().some((i) => i.depth < 0)) requestAnimationFrame(() => focus?.scrollIntoView({block: 'start'}))
  })

  return (
    <section aria-label="Kryphocron thread">
      <Switch>
        <Match when={thread.error}>
          <div class="notice" role="alert">
            <span>Couldn't load this thread.</span>
          </div>
        </Match>
        <Match when={thread.loading && !items().length}>
          <p class="muted pad">Loading…</p>
        </Match>
        <Match when={items().length}>
          <ol class="v2-thread">
            <For each={items()}>
              {(item) => (
                <li
                  classList={{'v2-reply': item.depth > 0}}
                  style={item.depth > 1 ? {'--indent': String(Math.min(item.depth - 1, MAX_INDENT))} : undefined}
                >
                  <Show when={isPost(item)} fallback={<Unavailable item={item} />}>
                    <Show
                      when={item.depth === 0}
                      fallback={
                        <PostCard
                          post={(item.value as {post: PostView}).post}
                          variant={item.depth < 0 ? 'parent' : 'reply'}
                          linked={item.depth < 0}
                        />
                      }
                    >
                      <div ref={focus} class="focus-anchor">
                        <PostCard post={(item.value as {post: PostView}).post} variant="focus" />
                      </div>
                      <LocalReplies parentUri={(item.value as {post: PostView}).post.uri} />
                    </Show>
                  </Show>
                </li>
              )}
            </For>
          </ol>
        </Match>
        <Match when={!thread.loading}>
          <p class="muted pad">This post was deleted or is not available to you.</p>
        </Match>
      </Switch>
    </section>
  )
}
