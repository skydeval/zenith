import {afterEach, describe, expect, it} from 'vitest'

import {stripExempted} from '#/horizon/umbrae/exemptions'
import {hiddenBlocks, hiddenMutes, noteFollowing, setHiddenBlockSubjects, setPublicSubscribedLists, resetFollowSeen} from '#/horizon/umbrae/lists'

const ME = 'did:plc:me'
const list = (name: string, subjects: string[]) => ({
  uri: `at://did:plc:owner/app.bsky.graph.list/${name}`,
  rkey: name,
  list: {name, purpose: 'app.bsky.graph.defs#modlist'},
  items: subjects.map((subject, i) => ({subject, uri: `at://did:plc:owner/app.bsky.graph.listitem/${name}${i}`})),
})

afterEach(() => {
  resetFollowSeen()
  setPublicSubscribedLists(ME, [])
  setHiddenBlockSubjects(ME, [])
})

describe('a list never blocks or mutes someone you follow', () => {
  it('lifts a list block or mute for an account you follow, and keeps it for others', () => {
    setPublicSubscribedLists(ME, [
      {list: list('blocks', ['did:plc:followed', 'did:plc:stranger']) as never, action: 'block'},
      {list: list('mutes', ['did:plc:followed', 'did:plc:stranger']) as never, action: 'mute'},
    ])
    noteFollowing('did:plc:followed', true)
    expect([...hiddenBlocks(ME).keys()]).toEqual(['did:plc:stranger'])
    expect([...hiddenMutes(ME).keys()]).toEqual(['did:plc:stranger'])
  })

  it('puts it back when you unfollow', () => {
    setPublicSubscribedLists(ME, [{list: list('blocks', ['did:plc:x']) as never, action: 'block'}])
    noteFollowing('did:plc:x', true)
    expect(hiddenBlocks(ME).has('did:plc:x')).toBe(false)
    noteFollowing('did:plc:x', false)
    expect(hiddenBlocks(ME).has('did:plc:x')).toBe(true)
  })

  it('never lifts a block of that one person', () => {
    setPublicSubscribedLists(ME, [{list: list('blocks', ['did:plc:x']) as never, action: 'block'}])
    setHiddenBlockSubjects(ME, ['did:plc:x'])
    noteFollowing('did:plc:x', true)
    expect(hiddenBlocks(ME).has('did:plc:x')).toBe(true)
  })

  it('counts an Umbrae follow inside an answer, lifting a public list’s block or mute the AppView set', () => {
    const blocks = new Map([['did:plc:q', list('blocks', ['did:plc:q'])]]) as never
    const body = {
      profiles: [
        {did: 'did:plc:q', handle: 'q.test', viewer: {}},
        {did: 'did:plc:pub', handle: 'pub.test', viewer: {blockingByList: {uri: 'at://did:plc:owner/app.bsky.graph.list/pubblock'}, mutedByList: {uri: 'at://did:plc:owner/app.bsky.graph.list/pubmute'}, muted: true}},
        {did: 'did:plc:other', handle: 'other.test', viewer: {blockingByList: {uri: 'at://did:plc:owner/app.bsky.graph.list/pubblock'}, blocking: 'at://did:plc:me/app.bsky.graph.block/1'}},
      ],
    }
    const quiet = new Set(['did:plc:q', 'did:plc:pub'])
    stripExempted(body, [], new Map(), blocks, (did) => quiet.has(did), true)
    const [q, pub, other] = body.profiles.map((p) => p.viewer as Record<string, unknown>)
    expect(q.blockingByList).toBeUndefined()
    expect(pub.blockingByList).toBeUndefined()
    expect(pub.mutedByList).toBeUndefined()
    expect(pub.muted).toBe(false)
    // Not followed through Umbrae: the AppView's list block and a direct block both stay.
    expect(other.blockingByList).toBeDefined()
    expect(other.blocking).toBeDefined()
  })

  it('goes by each view’s own follow inside an answer', () => {
    const blocks = new Map([['did:plc:a', list('blocks', ['did:plc:a'])], ['did:plc:b', list('blocks', ['did:plc:b'])]]) as never
    const body = {
      profiles: [
        {did: 'did:plc:a', handle: 'a.test', viewer: {following: 'at://did:plc:me/app.bsky.graph.follow/1'}},
        {did: 'did:plc:b', handle: 'b.test', viewer: {}},
      ],
    }
    stripExempted(body, [], new Map(), blocks)
    expect((body.profiles[0].viewer as {blockingByList?: unknown}).blockingByList).toBeUndefined()
    expect((body.profiles[1].viewer as {blockingByList?: unknown}).blockingByList).toBeDefined()
  })
  it('lifts a public list’s block or mute the AppView set on someone you follow, keeping a block of one person', () => {
    const body = {
      profiles: [
        {did: 'did:plc:f', handle: 'f.test', viewer: {following: 'at://did:plc:me/app.bsky.graph.follow/2', blocking: 'at://did:plc:owner/app.bsky.graph.list/pubblock', blockingByList: {uri: 'at://did:plc:owner/app.bsky.graph.list/pubblock'}, mutedByList: {uri: 'at://did:plc:owner/app.bsky.graph.list/pubmute'}, muted: true}},
        {did: 'did:plc:d', handle: 'd.test', viewer: {following: 'at://did:plc:me/app.bsky.graph.follow/3', blocking: 'at://did:plc:me/app.bsky.graph.block/4', blockingByList: {uri: 'at://did:plc:owner/app.bsky.graph.list/pubblock'}}},
        {did: 'did:plc:s', handle: 's.test', viewer: {blocking: 'at://did:plc:owner/app.bsky.graph.list/pubblock', blockingByList: {uri: 'at://did:plc:owner/app.bsky.graph.list/pubblock'}, mutedByList: {uri: 'at://did:plc:owner/app.bsky.graph.list/pubmute'}, muted: true}},
      ],
    }
    expect(stripExempted(body, [])).toBe(true)
    const [f, d, s] = body.profiles.map((p) => p.viewer as Record<string, unknown>)
    expect(f.blocking).toBeUndefined()
    expect(f.blockingByList).toBeUndefined()
    expect(f.mutedByList).toBeUndefined()
    expect(f.muted).toBe(false)
    // Followed but also blocked directly: the direct block stays.
    expect(d.blocking).toBe('at://did:plc:me/app.bsky.graph.block/4')
    // Not followed: the list still applies.
    expect(s.blockingByList).toBeDefined()
    expect(s.muted).toBe(true)
  })
})
