/*
 * IMDb link cards. IMDb's pages refuse the link card reader, so a title or a
 * person is read from IMDb's own lookup (the one its search box uses) on
 * Zenith Social's server, `/imdb/<id>`, and made into a card: the name and
 * year, what it is and who's in it, and the poster or photo.
 */

/** An IMDb title or person address: its id (`tt…` or `nm…`), or undefined. */
export function imdbIdOf(url: string): string | undefined {
  const m = /^https?:\/\/(?:www\.|m\.)?imdb\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:title|name)\/((?:tt|nm)\d{5,10})\b/i.exec(url)
  return m ? m[1]!.toLowerCase() : undefined
}

export type ImdbCard = {title: string; description: string; image?: string}

const KINDS: Record<string, string> = {
  feature: 'Movie',
  movie: 'Movie',
  'TV series': 'TV series',
  'TV mini-series': 'TV mini-series',
  'TV movie': 'TV movie',
  'TV special': 'TV special',
  short: 'Short',
  'video game': 'Video game',
  video: 'Video',
  musicVideo: 'Music video',
  podcastSeries: 'Podcast series',
}

type Suggestion = {id?: string; l?: string; q?: string; qid?: string; s?: string; y?: number; yr?: string; i?: {imageUrl?: string}}

/** The card for `id` from IMDb's lookup answer, or undefined when it doesn't name it. */
export function imdbCardOf(id: string, answer: unknown): ImdbCard | undefined {
  const list = ((answer as {d?: Suggestion[]})?.d ?? []).filter(Boolean)
  const d = list.find((x) => x.id === id)
  if (!d?.l) return undefined
  const years = d.yr ?? (d.y ? String(d.y) : '')
  const title = years ? `${d.l} (${years})` : d.l
  const kind = d.q ? (KINDS[d.q] ?? d.q) : ''
  const description = [kind, d.s].filter(Boolean).join(' · ')
  /* The picture at 600px wide: IMDb's image server sizes it from the address. */
  const image = d.i?.imageUrl ? d.i.imageUrl.replace(/\._V1_[^/]*\.(jpe?g|png)$/i, '._V1_SX600.$1') : undefined
  return {title, description, image}
}

/** Read `id`'s card from IMDb (server side). */
export async function fetchImdbCard(id: string, fetcher: typeof fetch = fetch): Promise<ImdbCard | undefined> {
  if (!/^(tt|nm)\d{5,10}$/.test(id)) return undefined
  const res = await fetcher(`https://v3.sg.media-imdb.com/suggestion/x/${id}.json`)
  if (!res.ok) return undefined
  return imdbCardOf(id, await res.json())
}
