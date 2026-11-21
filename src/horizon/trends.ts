import {hasMutedWord} from '@bsky/sdk/moderation'

import {app} from '../lexicons'
import type {Bridge} from './bridge'

/*
 * Trending topics, as the shared useGetTrendsQuery reads them: the AppView's
 * getTrends with your interests and content languages as headers, then
 * filtered by your muted words and de-duplicated by link. Each topic's link
 * is mapped to this client's routes.
 */
export type Trend = {topic: string; displayName: string; link: string; category?: string; postCount?: number; status?: string}

export function filterTrends(trends: Trend[], mutedWords: unknown[], limit: number): Trend[] {
  const seen = new Set<string>()
  return trends
    .filter((t) => !hasMutedWord({mutedWords: mutedWords as never, text: `${t.topic} ${t.displayName} ${t.category}`}))
    .filter((t) => (seen.has(t.link) ? false : (seen.add(t.link), true)))
    .slice(0, limit)
}

export async function getTrends(
  bridge: Bridge,
  input: {interests: string[]; contentLanguages: string[]; mutedWords: unknown[]; limit?: number},
): Promise<Trend[]> {
  const r = (await bridge.clients.appviewClient.call(app.bsky.unspecced.getTrends, {limit: 25} as never, {
    headers: {'x-atproto-bsky-topics': input.interests.join(','), 'Accept-Language': input.contentLanguages.join(',')},
  } as never)) as unknown as {trends?: Trend[]}
  return filterTrends(r.trends ?? [], input.mutedWords, input.limit ?? 5)
}

/** A trend's link in this client: feeds open the feed screen; search, hashtags and starter packs keep their paths. */
export function trendHref(link: string): string {
  const feed = /^\/profile\/([^/]+)\/feed\/([^/?#]+)/.exec(link)
  if (feed) return `/feed/${feed[1]}/${feed[2]}`
  return link
}
