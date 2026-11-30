import {type Client} from '@atproto/lex'
import {deleteLike, like} from '@bsky/sdk'
import {describe, expect, it, vi} from 'vitest'

/* An account that isn't Private: likes and reposts are public writes. */
vi.mock('#/horizon/umbrae/private-writes', () => ({
  interactPrivately: async () => undefined,
  isPrivateSpaceRecord: () => false,
  deletePrivateSpaceRecord: async () => {},
}))

import type {PostView} from '../types'
import {clearInteractionError, interactionError, isOn, shownCount, toggle} from './interactions'

let n = 0
function post(over: Partial<PostView> = {}): PostView {
  n++
  return {
    uri: `at://did:plc:test/app.bsky.feed.post/p${n}`,
    cid: `cid${n}`,
    author: {did: 'did:plc:test', handle: 'test.test'},
    record: {text: 'hi', createdAt: new Date().toISOString()},
    indexedAt: new Date().toISOString(),
    likeCount: 10,
    repostCount: 2,
    ...over,
  }
}

type Call = {action: unknown; input: unknown}

/** A fake PDS client. Each call waits for `release()` unless `auto` is set. */
function fakeClient({auto = true, fail = false} = {}) {
  const calls: Call[] = []
  const waiting: Array<() => void> = []
  let made = 0
  const client = {
    async call(action: unknown, input: unknown) {
      calls.push({action, input})
      if (!auto) await new Promise<void>((r) => waiting.push(r))
      if (fail) throw new Error('offline')
      if (action === like) return {uri: `at://did:plc:me/app.bsky.feed.like/l${++made}`}
      return undefined
    },
  } as unknown as Client
  return {
    client,
    calls,
    release: () => waiting.shift()?.(),
  }
}

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('optimistic like', () => {
  it('shows the like at once and writes it', async () => {
    const p = post()
    const f = fakeClient()
    toggle(f.client, p, 'like')
    expect(isOn(p, 'like')).toBe(true)
    expect(shownCount(p, 'like')).toBe(11)
    await flush()
    expect(f.calls.map((c) => c.action)).toEqual([like])
  })

  it('folds taps made while a write runs into one more write', async () => {
    const p = post()
    const f = fakeClient({auto: false})
    toggle(f.client, p, 'like') // like: create starts
    toggle(f.client, p, 'like') // unlike while create runs
    toggle(f.client, p, 'like') // like again
    expect(isOn(p, 'like')).toBe(true)
    expect(shownCount(p, 'like')).toBe(11)
    f.release()
    await flush()
    // Wanted state equals the server state after the create: no more writes.
    expect(f.calls.map((c) => c.action)).toEqual([like])
  })

  it('undoes a like that finished while an unlike was asked', async () => {
    const p = post()
    const f = fakeClient({auto: false})
    toggle(f.client, p, 'like')
    toggle(f.client, p, 'like')
    expect(isOn(p, 'like')).toBe(false)
    expect(shownCount(p, 'like')).toBe(10)
    f.release()
    await flush()
    f.release()
    await flush()
    expect(f.calls.map((c) => c.action)).toEqual([like, deleteLike])
    expect((f.calls[1]!.input as string).startsWith('at://did:plc:me/app.bsky.feed.like/')).toBe(true)
  })

  it('rolls back and reports a failed write', async () => {
    clearInteractionError()
    const p = post()
    const f = fakeClient({fail: true})
    toggle(f.client, p, 'like')
    expect(isOn(p, 'like')).toBe(true)
    await flush()
    expect(isOn(p, 'like')).toBe(false)
    expect(shownCount(p, 'like')).toBe(10)
    expect(interactionError()).toMatch(/Couldn't like that post/)
  })

  it('unlikes a post liked before the page loaded', async () => {
    const existing = 'at://did:plc:me/app.bsky.feed.like/old'
    const p = post({viewer: {like: existing}, likeCount: 5})
    const f = fakeClient()
    expect(isOn(p, 'like')).toBe(true)
    toggle(f.client, p, 'like')
    expect(isOn(p, 'like')).toBe(false)
    expect(shownCount(p, 'like')).toBe(4)
    await flush()
    expect(f.calls).toEqual([{action: deleteLike, input: existing}])
  })
})

describe('the same post in several columns', () => {
  it('shows the newest copy’s counts everywhere', async () => {
    const {notePost} = await import('./post-fresh')
    const old = post({likeCount: 1})
    const newer = {...old, likeCount: 2}
    notePost(old)
    notePost(newer)
    expect(shownCount(old, 'like')).toBe(2)
    /* An old copy shown again (from a cache) doesn't win back. */
    notePost(old)
    expect(shownCount(old, 'like')).toBe(2)
  })

  it('doesn’t count your like twice when a newer copy already has it', async () => {
    const {notePost} = await import('./post-fresh')
    const p = post({likeCount: 5})
    notePost(p)
    const {client} = fakeClient()
    toggle(client, p, 'like')
    expect(shownCount(p, 'like')).toBe(6)
    notePost({...p, likeCount: 6, viewer: {like: 'at://did:plc:me/app.bsky.feed.like/x'}})
    expect(shownCount(p, 'like')).toBe(6)
    expect(isOn(p, 'like')).toBe(true)
  })
})

describe('a sign-in that ended', () => {
  it('says so plainly instead of the library’s words', async () => {
    clearInteractionError()
    const client = {
      async call() {
        throw new Error('Unexpected fetchHandler() error: The session was deleted by another process')
      },
    } as unknown as Client
    const p = post()
    toggle(client, p, 'like')
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
    expect(interactionError()).toMatch(/signed out\. Sign in again/)
    expect(isOn(p, 'like')).toBe(false)
  })
})
