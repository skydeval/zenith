import {RichText as AtRichText} from '@bsky/sdk/richtext'

/**
 * The first finished web link in `text`, found as Bluesky finds links (so
 * `www.example.com/…` and `example.com/…` count, with a real domain ending,
 * and the punctuation that ends a sentence after one is left off). A link is
 * finished once something follows it (a space or a new line), or when it
 * was pasted whole (`pasted`); a link still being typed at the end of the
 * text isn't, so a pause halfway through one never reads half an address.
 */
export function firstLink(text: string, pasted = false): string | undefined {
  if (!/https?:\/\/|\.[a-z]{2,}/i.test(text)) return undefined
  const rt = new AtRichText({text})
  rt.detectFacetsWithoutResolution()
  let at = 0
  for (const seg of rt.segments()) {
    const end = at + seg.text.length
    if (seg.isLink() && seg.link?.uri) {
      const finished = end < text.length || pasted
      if (!finished) return undefined
      const url = seg.link.uri
      return url.length > 'https://'.length ? url : undefined
    }
    at = end
  }
  return undefined
}
