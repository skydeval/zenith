import type {Facet} from '../types'

export type Segment =
  | {kind: 'text'; text: string}
  | {kind: 'link'; text: string; uri: string}
  | {kind: 'mention'; text: string; did: string}
  | {kind: 'tag'; text: string; tag: string}

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/**
 * Splits post text into plain and linked runs. Facet offsets count UTF-8
 * bytes, not string indexes, so the slicing happens on the encoded bytes.
 */
export function segments(text: string, facets: Facet[] | undefined): Segment[] {
  if (!facets?.length) return [{kind: 'text', text}]
  const bytes = encoder.encode(text)
  const sorted = [...facets].sort((a, b) => a.index.byteStart - b.index.byteStart)
  const out: Segment[] = []
  let cursor = 0
  for (const f of sorted) {
    const {byteStart, byteEnd} = f.index
    if (byteStart < cursor || byteEnd > bytes.length || byteEnd <= byteStart) continue
    if (byteStart > cursor) out.push({kind: 'text', text: decoder.decode(bytes.slice(cursor, byteStart))})
    const run = decoder.decode(bytes.slice(byteStart, byteEnd))
    const feature = f.features[0] as {uri?: unknown; did?: unknown; tag?: unknown} | undefined
    if (typeof feature?.uri === 'string') out.push({kind: 'link', text: run, uri: feature.uri})
    else if (typeof feature?.did === 'string') out.push({kind: 'mention', text: run, did: feature.did})
    else if (typeof feature?.tag === 'string') out.push({kind: 'tag', text: run, tag: feature.tag})
    else out.push({kind: 'text', text: run})
    cursor = byteEnd
  }
  if (cursor < bytes.length) out.push({kind: 'text', text: decoder.decode(bytes.slice(cursor))})
  return out
}

/** Only http(s) links are rendered as links; anything else stays text. */
export function safeHref(uri: string) {
  try {
    const u = new URL(uri)
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : undefined
  } catch {
    return undefined
  }
}

export function shortUrl(uri: string) {
  try {
    const u = new URL(uri)
    const path = u.pathname === '/' ? '' : u.pathname
    const s = u.host.replace(/^www\./, '') + path
    return s.length > 40 ? s.slice(0, 39) + '…' : s
  } catch {
    return uri
  }
}

/**
 * The text with each link's full address in place of its shortened label
 * (Bluesky shortens long links in the text and keeps the address in the link),
 * as the shared "Copy post text" gives it. Mentions and hashtags stay as written.
 */
export function textWithFullLinks(text: string, facets: Facet[] | undefined): string {
  return segments(text, facets)
    .map((s) => (s.kind === 'link' && safeHref(s.uri) ? s.uri : s.text))
    .join('')
}
