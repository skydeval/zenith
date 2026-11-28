/*
 * A hidden post shows the moment it's sent (no felt lag), as a kryphocron
 * post does (`private/composer/success.ts`): `postHidden` keeps stock views of
 * what it wrote here, and the composer hands them to the open thread, which
 * inserts them under the post replied to, whatever kind that post is.
 *
 * Text, links and labels show at once; images and quotes fill in when the
 * thread is next read from prism.
 */

import {type app} from '#/lexicons'

type ThreadItem = app.bsky.unspecced.getPostThreadV2.ThreadItem

let last:
  | {replyToUri: string | undefined; posts: app.bsky.feed.defs.PostView[]}
  | undefined

/** Keep what a hidden compose just wrote, for the composer's success step. */
export function keepHiddenWrite(
  replyToUri: string | undefined,
  posts: app.bsky.feed.defs.PostView[],
) {
  last = {replyToUri, posts}
}

/**
 * The composer's success data for the hidden compose just written, taken
 * once: each post a thread item one level below the one before.
 */
export function takeHiddenPostSuccessData():
  {replyToUri?: string; posts: ThreadItem[]} | undefined {
  const taken = last
  last = undefined
  if (!taken || taken.posts.length === 0) return undefined
  return {
    replyToUri: taken.replyToUri,
    posts: taken.posts.map((post, depth) => ({
      uri: post.uri,
      depth,
      value: {
        $type: 'app.bsky.unspecced.defs#threadItemPost',
        post,
        moreParents: false,
        moreReplies: 0,
        opThread: false,
        hiddenByThreadgate: false,
        mutedByViewer: false,
      },
    })),
  }
}
