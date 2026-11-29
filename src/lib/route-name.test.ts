import {describe, expect, it} from 'vitest'

import {routeName, sameSection} from './route-name'

describe('page columns', () => {
  it('names a page from its address', () => {
    expect(routeName('/settings')).toBe('Settings')
    expect(routeName('/settings/appearance')).toBe('Appearance')
    expect(routeName('/hashtag/art%20jam')).toBe('#art jam')
    expect(routeName('/profile/sam.test')).toBe('@sam.test')
    expect(routeName('/profile/sam.test/followers')).toBe('@sam.test: followers')
    expect(routeName('/profile/did%3Aplc%3Aabc')).toBe('Profile')
    expect(routeName('/topic/Cats?x=1')).toBe('Cats')
  })

  it('keeps moves within Settings (and the pages it links to), Moderation, Help and Chats in one column', () => {
    expect(sameSection('/settings', '/settings/appearance')).toBe(true)
    expect(sameSection('/moderation', '/moderation/muted-words')).toBe(true)
    expect(sameSection('/settings', '/moderation')).toBe(true)
    expect(sameSection('/settings', '/about/support')).toBe(true)
    expect(sameSection('/settings', '/messages/settings')).toBe(true)
    expect(sameSection('/messages/settings', '/settings')).toBe(true)
    expect(sameSection('/settings', '/messages')).toBe(false)
    expect(sameSection('/messages', '/messages/convo')).toBe(true)
    expect(sameSection('/hashtag/a', '/hashtag/b')).toBe(false)
    expect(sameSection('/profile/a', '/profile/a/followers')).toBe(false)
  })

  it('names Umbrae community pages', () => {
    expect(routeName('/communities')).toBe('Communities')
    expect(routeName('/community/founders?app=did%3Aweb%3Aprism.example%23umbrae_app')).toBe('Community')
    expect(routeName(`/community/founders/feed/${encodeURIComponent('at:space/did:plc:c/tools.umbrae.space/community/did:plc:a/tools.umbrae.feed/3k')}`)).toBe('Community feed')
    expect(routeName(`/lists/umbrae-shared/${encodeURIComponent('at:space/did:plc:c/x')}`)).toBe('Shared list')
  })

  it('names Umbrae lists, posts and settings', () => {
    expect(routeName('/lists/umbrae/3n3i3t7uzhc2e')).toBe('List')
    expect(routeName('/profile/did:plc:abc/hpost/3n3i6ecmp4s22')).toBe('Post')
    expect(routeName('/settings/hidden-posts')).toBe('Umbrae')
  })
})
