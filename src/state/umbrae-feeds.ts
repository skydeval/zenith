import {createRoot} from 'solid-js'

import {type Client} from '@atproto/lex'

import {fetchPostViews} from '#/horizon/umbrae/adapt'
import {getHiddenFeedSkeleton} from '#/horizon/umbrae/audience-records'
import {servingManagingApp} from '#/horizon/umbrae/profile-scopes'
import {getCurrentClients} from '#/horizon/routing/current-clients'

import type {PostView} from '../types'
import {createFeed, type Feed} from './feed'
import {justMade, makeUmbraeFeed} from './umbrae-records'

/*
 * Umbrae feeds (v0.10.6 feed generators): a feed for one of your audiences,
 * answered by prism, which serves the Umbrae posts in that audience the
 * reader may see, newest first. A generator naming any other service isn't
 * asked (prism would only say it doesn't know it).
 */

const feeds = new Map<string, Feed>()

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/* A feed made moments ago isn't known to prism yet: ask again until it is. */
async function skeleton(pds: Client, generator: {uri: string; service: string}, cursor: string | undefined) {
  for (;;) {
    try {
      return await getHiddenFeedSkeleton(pds, generator, {limit: 30, cursor})
    } catch (e) {
      if (!justMade(generator.uri)) throw e
      await wait(2000)
    }
  }
}

/** The posts of an Umbrae feed, paged, kept while you move around. */
export function umbraeFeedOf(generator: {uri: string; service: string}): Feed {
  const key = `umbrae-feed|${generator.uri}|${getCurrentClients()?.did ?? ''}`
  let f = feeds.get(key)
  if (!f) {
    f = createRoot(() =>
      createFeed(async (cursor) => {
        const c = getCurrentClients()
        if (!c) return {feed: []}
        const page = await skeleton(c.pdsClient, generator, cursor)
        if (!page) return {feed: []}
        const views = await fetchPostViews(c.pdsClient, c.appviewClient, page.posts)
        const feed = page.posts.flatMap((uri) => {
          const post = views.get(uri) as PostView | undefined
          return post ? [{post}] : []
        })
        return {feed, cursor: page.cursor, fetched: page.posts.length}
      }),
    )
    feeds.set(key, f)
  }
  return f
}

/** Make an Umbrae feed for one of your audiences, answered by prism. */
export async function makePrismUmbraeFeed(input: {audience: string; displayName: string; description?: string}): Promise<{uri: string}> {
  const service = await servingManagingApp()
  if (!service) throw new Error('Umbrae feeds aren’t available just now.')
  return makeUmbraeFeed({...input, service})
}
