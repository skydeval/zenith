/*
 * GIFs from Bluesky's GIF service (KLIPY behind it), read
 * gifPicker queries do: 30 at a time, PG-13, the web client key, and the
 * reader's region. Previews load through Bluesky's GIF proxy hostnames.
 */
export const GIF_SERVICE = 'https://gifs.bsky.app'

type MediaObject = {url: string; dims: [number, number]; duration: number; size: number}
export type Gif = {
  id: string
  title: string
  content_description: string
  url: string
  media_formats: Record<'preview' | 'gif' | 'tinygif', MediaObject> & Partial<Record<'mp4' | 'webm', MediaObject>>
  [k: string]: unknown
}
export type GifPage = {next: string; results: Gif[]}

function region(): string | undefined {
  try {
    const tag = new Intl.Locale(navigator.language)
    return tag.region?.toLowerCase()
  } catch {
    return undefined
  }
}

export function gifParams(input: Record<string, string | undefined>, regionCode = region()): string {
  const params = new URLSearchParams()
  params.set('client_key', 'bluesky-web')
  params.set('limit', '30')
  params.set('contentfilter', 'low')
  if (regionCode) params.set('locale', regionCode)
  for (const [k, v] of Object.entries(input)) if (v !== undefined) params.set(k, v)
  return params.toString()
}

async function read(path: string, input: Record<string, string | undefined>): Promise<GifPage> {
  const res = await fetch(`${GIF_SERVICE}/klipy/v2/${path}?${gifParams(input)}`, {headers: {'Content-Type': 'application/json'}})
  if (!res.ok) throw new Error(`Failed to fetch KLIPY API (status ${res.status})`)
  const body = (await res.json()) as GifPage
  return {next: body.next, results: body.results}
}

export const featuredGifs = (pos?: string) => read('featured', {pos})
export const searchGifs = (q: string, pos?: string) => read('search', {q, pos})

/** the shared gifPreviewUrl: a provider's CDN URL through Bluesky's GIF proxy. */
export function gifPreviewUrl(gifUrl: string): string {
  try {
    const url = new URL(gifUrl)
    if (url.hostname === 'media.tenor.com') url.hostname = 't.gifs.bsky.app'
    else if (url.hostname === 'static.klipy.com') url.hostname = 'k.gifs.bsky.app'
    return url.href
  } catch {
    return ''
  }
}
