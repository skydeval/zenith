import {type Client} from '@atproto/lex'
import {deleteFollow, follow} from '@bsky/sdk'
import {describe, expect, it} from 'vitest'

import type {ProfileDetailed} from '../types'
import {followerCount, isFollowing, toggleFollow} from './follows'

let n = 0
const profile = (over: Partial<ProfileDetailed> = {}): ProfileDetailed => ({
  did: `did:plc:p${++n}`,
  handle: `p${n}.test`,
  followersCount: 7,
  ...over,
})

function client({fail = false} = {}) {
  const calls: Array<{action: unknown; input: unknown}> = []
  const c = {
    async call(action: unknown, input: unknown) {
      calls.push({action, input})
      if (fail) throw new Error('offline')
      return {uri: 'at://did:plc:me/app.bsky.graph.follow/f1'}
    },
  } as unknown as Client
  return {c, calls}
}

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('follow', () => {
  it('follows at once and writes a follow record', async () => {
    const p = profile()
    const f = client()
    toggleFollow(f.c, p)
    expect(isFollowing(p)).toBe(true)
    expect(followerCount(p)).toBe(8)
    await flush()
    expect(f.calls).toEqual([{action: follow, input: {did: p.did}}])
  })

  it('unfollows an existing follow by its record', async () => {
    const p = profile({viewer: {following: 'at://did:plc:me/app.bsky.graph.follow/old'}})
    const f = client()
    toggleFollow(f.c, p)
    expect(isFollowing(p)).toBe(false)
    await flush()
    expect(f.calls).toEqual([{action: deleteFollow, input: 'at://did:plc:me/app.bsky.graph.follow/old'}])
  })

  it('rolls back when the write fails', async () => {
    const p = profile()
    const f = client({fail: true})
    toggleFollow(f.c, p)
    await flush()
    expect(isFollowing(p)).toBe(false)
    expect(followerCount(p)).toBe(7)
  })
})
