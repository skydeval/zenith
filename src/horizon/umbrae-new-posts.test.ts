import {describe, expect, it} from 'vitest'

import {readNotificationPrefs} from '#/horizon/umbrae/notification-prefs'
import {toStockNotification} from '#/horizon/umbrae/notifications-page'

describe('your Umbrae notification choices', () => {
  it('read off when there’s no record, no choice, or one this version doesn’t know', () => {
    expect(readNotificationPrefs(undefined).newPosts).toBe('off')
    expect(readNotificationPrefs({createdAt: '2026-12-01T00:00:00Z'}).newPosts).toBe('off')
    expect(readNotificationPrefs({newPosts: 'everything'}).newPosts).toBe('off')
  })

  it('read the choice that was saved', () => {
    expect(readNotificationPrefs({newPosts: 'groups'}).newPosts).toBe('groups')
    expect(readNotificationPrefs({newPosts: 'all'}).newPosts).toBe('all')
  })
})

const item = (reason: string) => ({
  reason,
  author: {did: 'did:plc:other', handle: 'other.test'},
  uri: 'at://did:plc:other/app.bsky.feed.post/1',
  cid: 'c',
  record: {text: 'hello group', createdAt: '2026-12-01T00:00:00Z'},
  indexedAt: '2026-12-01T00:00:01Z',
  isRead: false,
})

describe('a new Umbrae post in your audience', () => {
  it('is drawn as the stock new-post row, with its text', () => {
    const n = toStockNotification(item('post'), undefined)
    expect(n?.reason).toBe('subscribed-post')
    expect(n?.record).toMatchObject({$type: 'app.bsky.feed.post', text: 'hello group'})
  })

  it('leaves the other reasons as they were', () => {
    expect(toStockNotification(item('mention'), undefined)?.reason).toBe('mention')
    expect(toStockNotification(item('somethingNew'), undefined)).toBeUndefined()
  })
})
