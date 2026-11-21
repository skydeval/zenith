import {describe, expect, it} from 'vitest'

import {filterTrends, trendHref} from './trends'

const t = (topic: string, link: string) => ({topic, displayName: topic, link})

describe('trending topics', () => {
  it('drops muted words and repeated links, then takes the first few', () => {
    const muted = [{value: 'spoilers', targets: ['content', 'tag'], actorTarget: 'all'}]
    const out = filterTrends([t('Big game', '/a'), t('Show spoilers', '/b'), t('Big game again', '/a'), t('Weather', '/c'), t('Music', '/d')], muted, 2)
    expect(out.map((x) => x.topic)).toEqual(['Big game', 'Weather'])
  })

  it('opens trending feeds on the feed screen', () => {
    expect(trendHref('/profile/trending.bsky.app/feed/abc')).toBe('/feed/trending.bsky.app/abc')
    expect(trendHref('/search?q=x')).toBe('/search?q=x')
    expect(trendHref('/hashtag/cats')).toBe('/hashtag/cats')
  })
})
