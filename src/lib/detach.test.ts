import {describe, expect, it} from 'vitest'

import {withDetachedQuote} from './detach'

describe('detaching a quote', () => {
  it('swaps a quote for the placeholder', () => {
    const e = {$type: 'app.bsky.embed.record#view', record: {$type: 'app.bsky.embed.record#viewRecord', uri: 'at://me/app.bsky.feed.post/1'}}
    expect(withDetachedQuote(e).record).toEqual({$type: 'app.bsky.embed.record#viewDetached', uri: 'at://me/app.bsky.feed.post/1', detached: true})
  })

  it('keeps the media of a quote with media', () => {
    const e = {
      $type: 'app.bsky.embed.recordWithMedia#view',
      media: {$type: 'app.bsky.embed.images#view', images: []},
      record: {record: {$type: 'app.bsky.embed.record#viewRecord', uri: 'at://me/app.bsky.feed.post/1'}},
    }
    const out = withDetachedQuote(e)
    expect(out.media).toBe(e.media)
    expect((out.record as {record: {$type: string}}).record.$type).toBe('app.bsky.embed.record#viewDetached')
  })

  it('leaves other embeds alone', () => {
    const e = {$type: 'app.bsky.embed.images#view', images: []}
    expect(withDetachedQuote(e)).toBe(e)
    expect(withDetachedQuote(undefined)).toBeUndefined()
  })
})
