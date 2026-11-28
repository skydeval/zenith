import type {PostView} from '../types'

/*
 * Thread Lens draws a post it couldn't show as a stand-in post: no content id,
 * an author of `handle.invalid`, no text, dated 1970. Its gap info is kept
 * against that very object, so a copy of it (a refreshed thread) isn't
 * recognised; this tells one by its shape, so it's never shown or kept as a
 * real post.
 */
export function isLensStub(post: PostView | undefined): boolean {
  return !!post && post.cid === '' && post.author?.handle === 'handle.invalid'
}
