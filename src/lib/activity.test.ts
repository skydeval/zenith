import {describe, expect, it} from 'vitest'

import {bellAllowed, nextFlags, OFF} from './activity'

const p = (allow: string | undefined, following: boolean, followedBy = false) =>
  ({did: 'did:plc:x', handle: 'x.test', viewer: {following: following ? 'at://f' : undefined, followedBy: followedBy ? 'at://g' : undefined}, associated: allow ? {activitySubscription: {allowSubscriptions: allow}} : undefined}) as never

describe('post alerts', () => {
  it('shows the bell to followers by default, to mutuals when asked, never when off', () => {
    expect(bellAllowed(p(undefined, true))).toBe(true)
    expect(bellAllowed(p(undefined, false))).toBe(false)
    expect(bellAllowed(p('mutuals', true))).toBe(false)
    expect(bellAllowed(p('mutuals', true, true))).toBe(true)
    expect(bellAllowed(p('none', true, true))).toBe(false)
  })

  it('needs posts for replies, and turns both off with posts', () => {
    expect(nextFlags(OFF, {reply: true})).toEqual({post: true, reply: true})
    expect(nextFlags({post: true, reply: true}, {post: false})).toEqual(OFF)
    expect(nextFlags({post: true, reply: true}, {reply: false})).toEqual({post: true, reply: false})
    expect(nextFlags(OFF, {post: true})).toEqual({post: true, reply: false})
  })
})
