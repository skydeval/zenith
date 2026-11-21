import {A, useParams} from '@solidjs/router'
import {createEffect, createMemo, createResource, createSignal, For, Match, on, onCleanup, onMount, Show, Switch} from 'solid-js'

import {KeyedFor} from '../components/KeyedFor'
import {LocalReplies} from '../components/LocalReplies'
import {PostCard} from '../components/PostCard'
import {displayName, postPath, postUri} from '../lib/paths'
import {useApp} from '../state/api-context'
import {noteHiddenReplies} from '../state/gates'
import {share} from '../lib/keep-same'
import {composer, localRepliesTo, localReplyUris} from '../state/reply'
import {forgetThread, loadOtherReplies, loadThread, threadParams, type ThreadItem} from '../state/threads'
import type {PostView} from '../types'
import {useScrollRoot} from '../state/scroll-root'

/*
 * A thread: parents above, the post, then replies in your
 * sort. Linear view shows each reply with its own chain below it; tree view
 * indents replies by depth. A reply with more below it links on to its own
 * thread. Replies the author hid or you muted wait behind "Show more
 * replies".
 */
/* How often a shown thread checks for new replies. */
const REFRESH_MS = 20_000

type PostItem = ThreadItem & {value: Extract<ThreadItem['value'], {post: PostView}>}
const isPost = (i: ThreadItem): i is PostItem => i.value.$type === 'app.bsky.unspecced.defs#threadItemPost'

function Missing(props: {item: ThreadItem}) {
  const text = () => {
    switch (props.item.value.$type) {
      case 'app.bsky.unspecced.defs#threadItemBlocked':
        return 'Post from an account you blocked or that blocked you.'
      case 'app.bsky.unspecced.defs#threadItemNoUnauthenticated':
        return 'This post is only visible to signed-in users.'
      default:
        return 'This post was deleted.'
    }
  }
  return <div class="post post-hidden">{text()}</div>
}

function Reply(props: {item: ThreadItem; tree: boolean; note?: string}) {
  const depth = () => Math.max(0, props.item.depth - 1)
  return (
    <li class="thread-reply" style={props.tree ? {'--depth': String(Math.min(depth(), 6))} : undefined} classList={{tree: props.tree, chained: !props.tree && depth() > 0}}>
      <Show when={isPost(props.item) && (props.item as PostItem)} fallback={<Missing item={props.item} />}>
        {(it) => (
          <>
            <Show when={props.note}>
              <p class="reply-note muted">{props.note}</p>
            </Show>
            <PostCard post={it().value.post} variant="reply" />
            <Show when={it().value.moreReplies > 0}>
              <A class="more-replies" href={postPath(it().value.post.uri)}>
                {it().value.moreReplies} more {it().value.moreReplies === 1 ? 'reply' : 'replies'}
              </A>
            </Show>
          </>
        )}
      </Show>
    </li>
  )
}

/** `uri`: the post to show, when it's in a column rather than at the address. */
export function Thread(props: {uri?: string}) {
  const params = useParams<{actor: string; rkey: string}>()
  const {bridge} = useApp()
  const uri = () => props.uri ?? postUri(decodeURIComponent(params.actor), decodeURIComponent(params.rkey))
  const key = () => `${uri()}|${threadParams().sort}|${threadParams().view}`
  /*
   * While it's shown, the thread is read again every so often, so new
   * replies come in. What came back unchanged keeps its rows; only new
   * replies and changed counts show up, with nothing reloading.
   */
  const [thread, {mutate}] = createResource(key, () => loadThread(bridge, uri()))
  let refreshing = false
  const refresh = async () => {
    const shown = thread()
    if (refreshing || !shown || document.visibilityState !== 'visible') return
    refreshing = true
    const k = key()
    try {
      forgetThread(uri())
      const next = await loadThread(bridge, uri())
      if (k === key() && !thread.loading) mutate(share(thread(), next))
    } catch {
      /* Try again next time. */
    } finally {
      refreshing = false
    }
  }
  const timer = setInterval(() => void refresh(), REFRESH_MS)
  onCleanup(() => clearInterval(timer))
  /* A reply was just sent: read the thread again now, and again shortly, while the server catches up. */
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
  const [others, setOthers] = createSignal<ThreadItem[]>()
  const [loadingOthers, setLoadingOthers] = createSignal(false)
  const [othersError, setOthersError] = createSignal<string>()
  let focus: HTMLDivElement | undefined

  const items = () => (thread.error ? [] : (thread()?.thread ?? []))
  /* Replies the thread's author hid for everyone, for the post menu's Show reply for everyone. */
  const noteHidden = (list: ThreadItem[]) =>
    noteHiddenReplies(list.filter((i) => isPost(i) && (i as PostItem).value.hiddenByThreadgate).map((i) => (i as PostItem).value.post.uri))
  createEffect(() => noteHidden(items()))
  const anchor = createMemo(() => items().find((i) => i.depth === 0))
  const parents = () => items().filter((i) => i.depth < 0)
  /* Replies you sent here show under the post, joined to it, so they're left out below. */
  const replies = () => {
    const mine = localReplyUris()
    return items().filter((i) => i.depth > 0 && !mine.has(i.uri))
  }
  const found = (u: string) => {
    const i = items().find((x) => x.uri === u)
    return i && isPost(i) ? i.value.post : undefined
  }
  const tree = () => threadParams().view === 'tree'

  const scroll = useScrollRoot()
  onMount(() => scroll.scrollTo(0))

  createEffect(() => {
    uri()
    setOthers(undefined)
  })

  /* Bring the focused post into view under its parents, and set the tab title: once per post, not at each refresh. */
  const anchorUri = createMemo(() => {
    const a = anchor()
    return a && isPost(a) ? a.value.post.uri : undefined
  })
  createEffect(
    on(anchorUri, (u) => {
      const a = anchor()
      if (!u || !a || !isPost(a)) return
      if (!props.uri) document.title = `${displayName(a.value.post.author)}: “${a.value.post.record.text.slice(0, 40)}” · Horizon`
      if (parents().length) requestAnimationFrame(() => focus?.scrollIntoView({block: 'start'}))
    }),
  )

  const showOthers = async () => {
    setLoadingOthers(true)
    setOthersError(undefined)
    try {
      const more = await loadOtherReplies(bridge, uri())
      noteHidden(more)
      setOthers(more)
    } catch (e) {
      setOthersError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoadingOthers(false)
    }
  }
  const otherNote = (i: ThreadItem) => {
    if (!isPost(i)) return undefined
    if (i.value.hiddenByThreadgate) return 'Hidden by the thread author'
    if (i.value.mutedByViewer) return 'From someone you muted'
    return undefined
  }

  return (
    <section aria-label="Thread">
      <Switch>
        <Match when={thread.error}>
          <div class="notice" role="alert">
            <span>Couldn't load this thread.</span>
          </div>
        </Match>
        <Match when={thread.loading && !thread()}>
          <p class="muted pad">Loading…</p>
        </Match>
        <Match when={anchor()}>
          {(a) => (
            <Show when={isPost(a()) && (a() as PostItem)} fallback={<Missing item={a()} />}>
              {(main) => (
                <>
                  <Show when={(parents()[0] && isPost(parents()[0]!) && (parents()[0] as PostItem).value.moreParents) || false}>
                    <A class="more-replies" href={postPath((parents()[0] as PostItem).value.post.uri)}>
                      Show earlier posts
                    </A>
                  </Show>
                  <ol class="ancestors">
                    <KeyedFor each={parents()} by={(p) => p.uri}>
                      {(p) => (
                        <li>
                          <Show when={isPost(p()) && (p() as PostItem)} fallback={<Missing item={p()} />}>
                            {(pp) => <PostCard post={pp().value.post} variant="parent" linked />}
                          </Show>
                        </li>
                      )}
                    </KeyedFor>
                  </ol>
                  <div ref={focus} class="focus-anchor" classList={{chain: localRepliesTo(main().value.post.uri).length > 0}}>
                    <PostCard post={main().value.post} variant="focus" />
                    <h2 class="sr">Replies</h2>
                    <LocalReplies parentUri={main().value.post.uri} found={found} />
                  </div>
                  <ol class="replies" classList={{'tree-view': tree()}}>
                    <KeyedFor each={replies()} by={(r) => r.uri}>
                      {(r) => <Reply item={r()} tree={tree()} />}
                    </KeyedFor>
                  </ol>
                  <Show when={thread()?.hasOtherReplies && !others()}>
                    <div class="feed-end">
                      <button type="button" class="btn" disabled={loadingOthers()} aria-busy={loadingOthers()} onClick={() => void showOthers()}>
                        {loadingOthers() ? 'Loading…' : 'Show more replies'}
                      </button>
                      <Show when={othersError()}>
                        <p class="setting-error-inline" role="alert">
                          Couldn't load: {othersError()}
                        </p>
                      </Show>
                    </div>
                  </Show>
                  <Show when={others()?.length}>
                    <ol class="replies other-replies" aria-label="Other replies" classList={{'tree-view': tree()}}>
                      <For each={others()?.filter((r) => !localReplyUris().has(r.uri))}>{(r) => <Reply item={r} tree={tree()} note={otherNote(r)} />}</For>
                    </ol>
                  </Show>
                </>
              )}
            </Show>
          )}
        </Match>
      </Switch>
    </section>
  )
}
