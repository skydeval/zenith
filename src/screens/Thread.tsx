import {useParams} from '@solidjs/router'
import {createEffect, createResource, For, Match, onMount, Show, Switch} from 'solid-js'

import {PostCard} from '../components/PostCard'
import {localRepliesTo} from '../state/reply'
import {displayName, postUri} from '../lib/paths'
import {useApp} from '../state/api-context'
import {loadThread} from '../state/threads'
import {isThreadPost, type PostView, type ThreadNode} from '../types'

type ThreadPost = Extract<ThreadNode, {$type: 'app.bsky.feed.defs#threadViewPost'}>

function ancestors(node: ThreadPost): Array<ThreadNode> {
  const out: ThreadNode[] = []
  let p = node.parent
  while (p) {
    out.unshift(p)
    p = isThreadPost(p) ? p.parent : undefined
  }
  return out
}

function Missing(props: {node: ThreadNode}) {
  return (
    <div class="post post-hidden">
      {props.node.$type === 'app.bsky.feed.defs#blockedPost'
        ? 'Post from an account you blocked or that blocked you.'
        : 'This post was deleted.'}
    </div>
  )
}

/*
 * Replies written in this session, shown at once under the post they answer.
 * A sent one stays until the thread is read again with it in.
 */
function LocalReplies(props: {parentUri: string}) {
  return (
    <For each={localRepliesTo(props.parentUri)}>
      {(r) => (
        <div class="post post-local" aria-busy={r.status === 'sending'}>
          <div class="post-meta">
            <b>You</b>
            <span class="dot" aria-hidden="true">
              ·
            </span>
            <span class="muted" role="status">
              {r.status === 'sending' ? 'Sending…' : 'Sent'}
            </span>
          </div>
          <p class="post-text">{r.text}</p>
        </div>
      )}
    </For>
  )
}

/** A reply and its own replies, a few levels deep. */
function Replies(props: {nodes: ThreadNode[] | undefined; parent: PostView; depth: number}) {
  return (
    <Show when={props.nodes?.length}>
      <ol class="replies" classList={{nested: props.depth > 0}}>
        <For each={props.nodes}>
          {(n) => (
            <li>
              <Show when={isThreadPost(n) && n} fallback={<Missing node={n} />}>
                {(r) => (
                  <>
                    <PostCard post={r().post} variant="reply" />
                    <Show when={props.depth < 3}>
                      <Replies nodes={r().replies} parent={r().post} depth={props.depth + 1} />
                    </Show>
                  </>
                )}
              </Show>
            </li>
          )}
        </For>
      </ol>
    </Show>
  )
}

export function Thread() {
  const params = useParams<{actor: string; rkey: string}>()
  const {api} = useApp()
  const uri = () => postUri(decodeURIComponent(params.actor), decodeURIComponent(params.rkey))
  const [thread] = createResource(uri, (u) => loadThread(api, u))
  let focus: HTMLDivElement | undefined

  onMount(() => window.scrollTo(0, 0))

  /* Bring the focused post into view under its parents, and set the tab title. */
  createEffect(() => {
    if (thread.error) return
    const t = thread()
    if (!isThreadPost(t)) return
    document.title = `${displayName(t.post.author)}: “${t.post.record.text.slice(0, 40)}” · Horizon`
    if (t.parent) requestAnimationFrame(() => focus?.scrollIntoView({block: 'start'}))
  })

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
        <Match when={thread()}>
          {(t) => (
            <Show when={isThreadPost(t()) && (t() as ThreadPost)} fallback={<Missing node={t()} />}>
              {(main) => (
                <>
                  <ol class="ancestors">
                    <For each={ancestors(main())}>
                      {(a) => (
                        <li>
                          <Show when={isThreadPost(a) && a} fallback={<Missing node={a} />}>
                            {(p) => <PostCard post={p().post} variant="parent" linked />}
                          </Show>
                        </li>
                      )}
                    </For>
                  </ol>
                  <div ref={focus} class="focus-anchor">
                    <PostCard post={main().post} variant="focus" />
                  </div>
                  <h2 class="sr">Replies</h2>
                  <LocalReplies parentUri={main().post.uri} />
                  <Replies nodes={main().replies} parent={main().post} depth={0} />
                </>
              )}
            </Show>
          )}
        </Match>
      </Switch>
    </section>
  )
}
