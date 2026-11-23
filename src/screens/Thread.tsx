import {A, useParams} from '@solidjs/router'
import {createEffect, createMemo, createResource, createSignal, For, Match, on, onCleanup, onMount, Show, Switch, useContext} from 'solid-js'

import type {QueryClient} from '@tanstack/query-core'
import {gapInfoOf, type LensState} from '#/horizon/thread-lens/adapt'

import {KeyedFor} from '../components/KeyedFor'
import {LensGap, LensMore} from '../components/LensRows'
import {reselectLens, watchLens} from '../state/thread-lens'
import {LocalReplies} from '../components/LocalReplies'
import {PostCard} from '../components/PostCard'
import {displayName, postPath, postUri} from '../lib/paths'
import {useApp} from '../state/api-context'
import {noteHiddenReplies} from '../state/gates'
import {share} from '../lib/keep-same'
import {type TreeRails, treeRails} from '../lib/thread-tree'
import {composer, localRepliesTo, localReplyUris} from '../state/reply'
import {forgetThread, loadOtherReplies, loadThread, threadParams, threadReadKey, type ThreadAnswer, type ThreadItem} from '../state/threads'
import type {PostView} from '../types'
import {LayerSettled, useScrollRoot} from '../state/scroll-root'
import {setScreenTitle} from '../state/titles'

/*
 * A thread: parents above, the post, then replies in your
 * sort. Linear view shows each reply with its own chain below it; tree view
 * indents replies by depth. A reply with more below it links on to its own
 * thread. Replies the author hid or you muted wait behind "Show more
 * replies".
 */
/* How often a shown thread checks for new replies. */
const REFRESH_MS = 20_000

/* Tree view indents this many levels at most. */
const MAX_TREE_DEPTH = 7

/* Thread Lens's rendered depth bound: 10 in linear view, 6 in tree view on a wide window. */
const renderedBelow = (view: 'tree' | 'linear') => (view === 'linear' ? 10 : 6)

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

/** A thread's Thread Lens state, when it came through the lens: its markers and its queue. */
type Lens = {state?: LensState; queueId?: string; below: number}

/** `linked`: in linear view, the next reply answers this one, so a line runs from this avatar down to it. */
function Reply(props: {item: ThreadItem; tree: boolean; note?: string; lens?: Lens; linked?: boolean; rails?: TreeRails}) {
  const depth = () => Math.max(0, props.item.depth - 1)
  /* Thread Lens: the lens's own row for more replies under this post. */
  const lensMore = () => props.lens?.state?.markers.get(props.item.uri)?.kind === 'replies'
  return (
    <li class="thread-reply" style={props.tree ? {'--indent': String(props.rails?.indent ?? 0)} : undefined} classList={{tree: props.tree, chained: !props.tree && depth() > 0}}>
      {/* Tree view: the branch lines into this reply, and past it for the levels still going (lib/thread-tree.ts). */}
      <Show when={props.tree && props.rails}>
        {(r) => (
          <>
            <For each={r().pass}>{(on, k) => <Show when={on}><span class="tree-pass" aria-hidden="true" style={{'--at': String(k())}} /></Show>}</For>
            <Show when={r().elbow}>
              {(e) => (
                <>
                  <span class="tree-elbow" aria-hidden="true" style={{'--at': String(r().indent - 1)}} />
                  {/* More replies to the same post below this one: the line carries on down. */}
                  <Show when={e() === 'tee'}>
                    <span class="tree-pass below" aria-hidden="true" style={{'--at': String(r().indent - 1)}} />
                  </Show>
                </>
              )}
            </Show>
          </>
        )}
      </Show>
      <Show when={isPost(props.item) && (props.item as PostItem)} fallback={<Missing item={props.item} />}>
        {(it) => (
          <>
            <Show when={props.note}>
              <p class="reply-note muted">{props.note}</p>
            </Show>
            <Show when={gapInfoOf(it().value.post)} fallback={<PostCard post={it().value.post} variant="reply" linked={props.linked} />}>
              {(gap) => <LensGap gap={gap()} queueId={props.lens?.queueId} />}
            </Show>
            <Show
              when={lensMore()}
              fallback={
                <Show when={it().value.moreReplies > 0}>
                  <A class="more-replies" href={postPath(it().value.post.uri)}>
                    {it().value.moreReplies} more {it().value.moreReplies === 1 ? 'reply' : 'replies'}
                  </A>
                </Show>
              }
            >
              <LensMore kind="replies" uri={props.item.uri} depth={props.item.depth} below={props.lens!.below} queueId={props.lens?.queueId} />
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
  const key = () => threadReadKey(bridge, uri())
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
      if (k === key() && !thread.loading) mutate(next.lensKey ? next : share(thread(), next))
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
  /*
   * Thread Lens: a "load more", "load earlier" or "retry" updates the held
   * answer in the query client; draw it again when it does.
   */
  const qc = (bridge.clients as {queryClient?: QueryClient}).queryClient
  createEffect(
    on(
      () => thread()?.lensKey,
      (k) => {
        if (!k || !qc) return
        onCleanup(watchLens(qc, k, () => {
          const next = reselectLens<ThreadAnswer>(qc, k)
          if (next) mutate(next)
        }))
      },
    ),
  )
  const lens = (): Lens | undefined => (thread()?.lensState ? {state: thread()!.lensState, queueId: thread()!.queueId, below: renderedBelow(threadParams().view)} : undefined)
  /* Replies the thread's author hid for everyone, for the post menu's Show reply for everyone. */
  const noteHidden = (list: ThreadItem[]) =>
    noteHiddenReplies(list.filter((i) => isPost(i) && (i as PostItem).value.hiddenByThreadgate).map((i) => (i as PostItem).value.post.uri))
  createEffect(() => noteHidden(items()))
  const anchor = createMemo(() => items().find((i) => i.depth === 0))
  const parents = () => items().filter((i) => i.depth < 0)
  /* Replies you sent here show under the post, joined to it, so they're left out below. */
  /* While the column slides this thread in, the posts around the main one wait (they'd interrupt the slide). */
  const settled = useContext(LayerSettled)
  const replies = () => {
    const mine = localReplyUris()
    return items().filter((i) => i.depth > 0 && !mine.has(i.uri))
  }
  /* Tree view: each reply's branch lines (depths capped, as the indent is). */
  const rails = createMemo(() => {
    const list = replies()
    const r = treeRails(list.map((x) => Math.min(x.depth, MAX_TREE_DEPTH)))
    return new Map(list.map((x, i) => [x.uri, r[i]!]))
  })
  /* The replies whose next reply answers them: a line runs down from their avatar to it (in tree view, into its branch). */
  const chained = createMemo(() => {
    const list = replies()
    const out = new Set<string>()
    list.forEach((r, i) => {
      if (list[i + 1] && list[i + 1]!.depth === r.depth + 1) out.add(r.uri)
    })
    return out
  })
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
      setScreenTitle(`Post by @${a.value.post.author.handle}`)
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
                  <Show
                    when={lens()?.state?.markers.get(parents()[0]?.uri ?? '')?.kind === 'parents'}
                    fallback={
                      <Show when={(parents()[0] && isPost(parents()[0]!) && (parents()[0] as PostItem).value.moreParents) || false}>
                        <A class="more-replies" href={postPath((parents()[0] as PostItem).value.post.uri)}>
                          Show earlier posts
                        </A>
                      </Show>
                    }
                  >
                    <LensMore kind="parents" uri={parents()[0]!.uri} depth={parents()[0]!.depth} below={lens()!.below} queueId={lens()?.queueId} />
                  </Show>
                  <ol class="ancestors">
                    <KeyedFor each={settled() ? parents() : []} by={(p) => p.uri}>
                      {(p) => (
                        <li>
                          <Show when={isPost(p()) && (p() as PostItem)} fallback={<Missing item={p()} />}>
                            {(pp) => (
                              <Show when={gapInfoOf(pp().value.post)} fallback={<PostCard post={pp().value.post} variant="parent" linked />}>
                                {(gap) => <LensGap gap={gap()} queueId={lens()?.queueId} />}
                              </Show>
                            )}
                          </Show>
                        </li>
                      )}
                    </KeyedFor>
                  </ol>
                  <div ref={focus} class="focus-anchor" classList={{chain: localRepliesTo(main().value.post.uri).length > 0}}>
                    <Show when={gapInfoOf(main().value.post)} fallback={<PostCard post={main().value.post} variant="focus" />}>
                      {(gap) => <LensGap gap={gap()} queueId={lens()?.queueId} anchor />}
                    </Show>
                    <h2 class="sr">Replies</h2>
                    <LocalReplies parentUri={main().value.post.uri} found={found} />
                  </div>
                  <ol class="replies" classList={{'tree-view': tree()}}>
                    <KeyedFor each={settled() ? replies() : []} by={(r) => r.uri}>
                      {(r) => <Reply item={r()} tree={tree()} lens={lens()} linked={chained().has(r().uri)} rails={tree() ? rails().get(r().uri) : undefined} />}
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
