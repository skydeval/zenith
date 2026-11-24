import {useParams} from '@solidjs/router'
import {createEffect, createMemo, createResource, Match, on, onCleanup, onMount, Show, Switch} from 'solid-js'

import {fetchPrivateThreadV2} from '#/horizon/private/thread/fetch'
import {PP_COLLECTION} from '#/horizon/private/uri'

import {KeyedFor} from '../components/KeyedFor'
import {LocalReplies} from '../components/LocalReplies'
import {PostCard} from '../components/PostCard'
import {share} from '../lib/keep-same'
import {displayName} from '../lib/paths'
import {composer, localRepliesTo, localReplyUris} from '../state/reply'
import type {PostView} from '../types'
import {useScrollRoot} from '../state/scroll-root'
import {handlesIn, replyPlace} from '../lib/reply-place'
import {setScreenTitle} from '../state/titles'
import {loadKryphocronThread, rememberKryphocronThread} from '../state/threads'

/*
 * A kryphocron thread, read through the shared thread fetch. It answers in
 * getPostThreadV2's flat shape: parents with negative depths, the opened post
 * at 0, then replies depth-first.
 */
const BELOW = 6
const MAX_INDENT = 5
/* How often a shown thread checks for new replies. */
const REFRESH_MS = 20_000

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
  /* Read ahead (hover, or a moment in view) when it can be: then it's there at once. */
  const [thread, {mutate}] = createResource(anchor, (a) => loadKryphocronThread(a) as unknown as ReturnType<typeof fetchPrivateThreadV2>)
  /* Read again while shown, so new replies come in; unchanged rows stay as they are. */
  let refreshing = false
  const refresh = async () => {
    if (refreshing || !thread() || thread.loading || document.visibilityState !== 'visible') return
    refreshing = true
    const a = anchor()
    try {
      const next = await fetchPrivateThreadV2(a, {below: BELOW})
      if (a === anchor() && !thread.loading) {
        mutate(share(thread(), next))
        rememberKryphocronThread(a, next)
      }
    } catch {
      /* Try again next time. */
    } finally {
      refreshing = false
    }
  }
  const timer = setInterval(() => void refresh(), REFRESH_MS)
  onCleanup(() => clearInterval(timer))
  const soon: ReturnType<typeof setTimeout>[] = []
  createEffect(
    on(
      composer.sent,
      () => {
        void refresh()
        soon.push(setTimeout(() => void refresh(), 2000), setTimeout(() => void refresh(), 6000))
      },
      {defer: true},
    ),
  )
  onCleanup(() => soon.forEach(clearTimeout))
  const onVisible = () => document.visibilityState === 'visible' && void refresh()
  document.addEventListener('visibilitychange', onVisible)
  onCleanup(() => document.removeEventListener('visibilitychange', onVisible))
  const all = () => (thread.error ? [] : ((thread()?.thread ?? []) as unknown as V2Item[]))
  /* Replies you sent here show under the post, joined to it, so they're left out of the list. */
  const items = () => {
    const mine = localReplyUris()
    return all().filter((i) => i.depth <= 0 || !mine.has(i.uri))
  }
  const found = (u: string) => {
    const i = all().find((x) => x.uri === u)
    return i && isPost(i) ? i.value.post : undefined
  }
  const main = () => items().find((i) => i.depth === 0)
  /* Who each reply answers, for its place said to screen readers. */
  const handleOf = createMemo(() => handlesIn(all().filter(isPost).map((i) => i.value.post)))
  let focus: HTMLDivElement | undefined

  const scroll = useScrollRoot()
  onMount(() => scroll.scrollTo(0))

  /* Once per post, not at each refresh. */
  const mainUri = createMemo(() => main()?.uri)
  createEffect(on(mainUri, () => {
    const m = main()
    if (!m || !isPost(m)) return
    setScreenTitle(`Post by @${m.value.post.author.handle}`)
    if (items().some((i) => i.depth < 0)) requestAnimationFrame(() => focus?.scrollIntoView({block: 'start'}))
  }))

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
            <KeyedFor each={items()} by={(i) => i.uri}>
              {(item) => (
                <li
                  classList={{'v2-reply': item().depth > 0}}
                  style={item().depth > 1 ? {'--indent': String(Math.min(item().depth - 1, MAX_INDENT))} : undefined}
                >
                  <Show when={isPost(item())} fallback={<Unavailable item={item()} />}>
                    <Show
                      when={item().depth === 0}
                      fallback={
                        <PostCard
                          post={(item().value as {post: PostView}).post}
                          variant={item().depth < 0 ? 'parent' : 'reply'}
                          linked={item().depth < 0}
                          srContext={item().depth > 0 ? replyPlace((item().value as {post: PostView}).post, item().depth, handleOf()) : undefined}
                        />
                      }
                    >
                      <div
                        ref={focus}
                        class="focus-anchor"
                        classList={{chain: localRepliesTo((item().value as {post: PostView}).post.uri).length > 0}}
                      >
                        <h2 class="sr">Post</h2>
                        <PostCard post={(item().value as {post: PostView}).post} variant="focus" />
                        <h2 class="sr">Replies</h2>
                        <LocalReplies parentUri={(item().value as {post: PostView}).post.uri} found={found} />
                      </div>
                    </Show>
                  </Show>
                </li>
              )}
            </KeyedFor>
          </ol>
        </Match>
        <Match when={!thread.loading}>
          <p class="muted pad">This post was deleted or is not available to you.</p>
        </Match>
      </Switch>
    </section>
  )
}
