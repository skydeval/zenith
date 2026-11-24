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

/**
 * Where a GIF link's GIF file is, as a .gif (not the video copy it plays
 * as): Tenor and KLIPY through Bluesky's GIF proxy, Giphy from its own
 * CDN, any other link that is itself a .gif as is. Undefined when there's
 * no GIF file to save.
 */
export function gifFileUrl(uri: string): string | undefined {
  let u: URL
  try {
    u = new URL(uri)
  } catch {
    return undefined
  }
  if (u.protocol !== 'https:') return undefined
  const isGif = /\.gif$/i.test(u.pathname)
  if (u.hostname === 'media.tenor.com' && isGif) return `https://t.gifs.bsky.app${u.pathname}`
  if (u.hostname === 'static.klipy.com' && isGif) return `https://k.gifs.bsky.app${u.pathname}`
  if (/(^|\.)giphy\.com$/.test(u.hostname)) {
    const id = giphyId(u)
    return id ? `https://i.giphy.com/media/${id}/giphy.gif` : undefined
  }
  return isGif ? u.href : undefined
}

/* A Giphy link's GIF id, from its page (giphy.com/gifs/name-ID) or media links. */
function giphyId(u: URL): string | undefined {
  const parts = u.pathname.split('/').filter(Boolean)
  if (u.hostname === 'giphy.com' || u.hostname === 'www.giphy.com') {
    return parts[0] === 'gifs' && parts[1] ? parts[1].split('-').pop() : undefined
  }
  if (parts[0] === 'media') {
    /* media/ID/file, or media/tracking/ID/file */
    const file = parts[parts.length - 1] ?? ''
    const id = parts.length >= 4 ? parts[2] : parts[1]
    return id && /\.(gif|webp|mp4)$/i.test(file) ? id : undefined
  }
  /* i.giphy.com/ID.gif */
  return parts.length === 1 ? parts[0]!.split('.')[0] : undefined
}
