import {A, useParams} from '@solidjs/router'
import {createEffect, createMemo, createResource, createSignal, For, Match, onMount, Show, Switch} from 'solid-js'

import {LocalReplies} from '../components/LocalReplies'
import {PostCard} from '../components/PostCard'
import {displayName, postPath, postUri} from '../lib/paths'
import {useApp} from '../state/api-context'
import {noteHiddenReplies} from '../state/gates'
import {loadOtherReplies, loadThread, threadParams, type ThreadItem} from '../state/threads'
import type {PostView} from '../types'
import {useScrollRoot} from '../state/scroll-root'

/*
 * A thread: parents above, the post, then replies in your
 * sort. Linear view shows each reply with its own chain below it; tree view
 * indents replies by depth. A reply with more below it links on to its own
 * thread. Replies the author hid or you muted wait behind "Show more
 * replies".
 */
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
  const [thread] = createResource(
    () => `${uri()}|${threadParams().sort}|${threadParams().view}`,
    () => loadThread(bridge, uri()),
  )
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
  const replies = () => items().filter((i) => i.depth > 0)
  const tree = () => threadParams().view === 'tree'

  const scroll = useScrollRoot()
  onMount(() => scroll.scrollTo(0))

  createEffect(() => {
    uri()
    setOthers(undefined)
  })

  /* Bring the focused post into view under its parents, and set the tab title. */
  createEffect(() => {
    const a = anchor()
    if (!a || !isPost(a)) return
    if (!props.uri) document.title = `${displayName(a.value.post.author)}: “${a.value.post.record.text.slice(0, 40)}” · Horizon`
    if (parents().length) requestAnimationFrame(() => focus?.scrollIntoView({block: 'start'}))
  })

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
                    <For each={parents()}>
                      {(p) => (
                        <li>
                          <Show when={isPost(p) && (p as PostItem)} fallback={<Missing item={p} />}>
                            {(pp) => <PostCard post={pp().value.post} variant="parent" linked />}
                          </Show>
                        </li>
                      )}
                    </For>
                  </ol>
                  <div ref={focus} class="focus-anchor">
                    <PostCard post={main().value.post} variant="focus" />
                  </div>
                  <h2 class="sr">Replies</h2>
                  <LocalReplies parentUri={main().value.post.uri} />
                  <ol class="replies" classList={{'tree-view': tree()}}>
                    <For each={replies()}>{(r) => <Reply item={r} tree={tree()} />}</For>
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
                      <For each={others()}>{(r) => <Reply item={r} tree={tree()} note={otherNote(r)} />}</For>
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
