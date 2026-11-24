/*
 * A saved file's name from what it came with: who posted it and the start
 * of what they wrote (or, with no text, the media's alt text), as
 * "alice.bsky.social - Sunset over the bay". Characters no file system
 * takes are dropped; long text is cut at a word. Falls back to `fallback`.
 */
const MAX = 60

export function mediaFileName(from: {handle?: string; text?: string; alt?: string}, fallback = 'video'): string {
  const clean = (s: string | undefined) =>
    (s ?? '')
      .replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  let words = clean(from.text?.split('\n').find((l) => l.trim())) || clean(from.alt)
  if (words.length > MAX) {
    const cut = words.slice(0, MAX)
    const space = cut.lastIndexOf(' ')
    words = (space > MAX / 2 ? cut.slice(0, space) : cut).trim()
  }
  const handle = clean(from.handle)
  const name = [handle, words].filter(Boolean).join(' - ').replace(/[. ]+$/, '')
  return name || fallback
}
