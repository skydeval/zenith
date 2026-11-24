import {createEffect, createResource, For, on, Show} from 'solid-js'

import {useApp} from '../state/api-context'
import {announceDeck} from '../state/deck'
import {localRepliesTo, type LocalReply} from '../state/reply'
import type {PostView, ProfileBasic} from '../types'
import {PostCard} from './PostCard'

/*
 * Replies written in this session, shown at once under the post they
 * answer, as ordinary replies joined to it by the thread line. Until the
 * thread is read again with the real one in, it's a stand-in built from
 * what was written, which can't be acted on yet; then the real post takes
 * its place, in the same spot, so nothing jumps or shows twice.
 *
 * `found`: the thread's own copy of a sent reply, once it has one.
 */
const profiles = new Map<string, Promise<ProfileBasic>>()

export function LocalReplies(props: {parentUri: string; found?: (uri: string) => PostView | undefined}) {
  const {api, bridge} = useApp()
  const did = bridge.clients.did
  const [me] = createResource(() => {
    let p = profiles.get(did)
    if (!p) {
      p = api.profile(did).catch(() => ({did, handle: bridge.clients.handle ?? did}) as ProfileBasic)
      profiles.set(did, p)
    }
    return p
  })
  const standIn = (r: LocalReply): PostView => ({
    uri: r.uri ?? `at://${did}/app.bsky.feed.post/${r.key}`,
    cid: r.key,
    author: me() ?? ({did, handle: bridge.clients.handle ?? did} as ProfileBasic),
    record: {$type: 'app.bsky.feed.post', text: r.text, createdAt: r.createdAt} as PostView['record'],
    indexedAt: r.createdAt,
    replyCount: 0,
    repostCount: 0,
    likeCount: 0,
    viewer: {},
  })
  return (
    <Show when={localRepliesTo(props.parentUri).length}>
      <ol class="local-replies" aria-label="Your replies">
        <For each={localRepliesTo(props.parentUri)}>
          {(r) => {
            const real = () => (r.uri ? props.found?.(r.uri) : undefined)
            /* Said through the shared live region (a status made along with its words isn't read). */
            createEffect(
              on(
                () => r.status,
                (st, was) => {
                  /* Not again for one already sent when the thread opens. */
                  if (was === undefined && st !== 'sending') return
                  announceDeck(st === 'sending' ? 'Sending your reply' : 'Reply sent')
                },
              ),
            )
            return (
              <li>
                <Show
                  when={real()}
                  fallback={
                    <>
                      <div class="post-standin" classList={{sending: r.status === 'sending'}}>
                        {/* Readable, but not yet something to open or act on: its links and actions are inert, not its text. */}
                        <PostCard post={standIn(r)} variant="reply" inactive />
                      </div>
                    </>
                  }
                >
                  {(p) => <PostCard post={p()} variant="reply" />}
                </Show>
              </li>
            )
          }}
        </For>
      </ol>
    </Show>
  )
}
