import type {PostView} from '../types'

/*
 * A thread reply's place, said to screen readers before it (the indents and
 * thread lines only show it): whose post it answers, and how deep it is.
 */
export function replyPlace(post: PostView, depth: number, handleOf?: (uri: string | undefined) => string | undefined) {
  const parentUri = (post.record as {reply?: {parent?: {uri?: string}}}).reply?.parent?.uri
  const handle = handleOf?.(parentUri)
  return `${handle ? `Reply to @${handle}` : 'Reply'}, level ${Math.max(1, depth)}.`
}

/** Look up a post's author handle by uri, among a thread's posts. */
export function handlesIn(posts: Iterable<PostView>) {
  const map = new Map<string, string>()
  for (const p of posts) map.set(p.uri, p.author.handle)
  return (uri: string | undefined) => (uri ? map.get(uri) : undefined)
}
