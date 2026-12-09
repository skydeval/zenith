import {type Client} from '@atproto/lex'
import {describe, expect, it} from 'vitest'

import type {PostView} from '../types'
import {
  BLOCKED_TEXT,
  blockPairs,
  CHECK_FAILED_TEXT,
  KRYPHOCRON_TEXT,
  quoteBlockedReason,
  replyBlockedReason,
  type SendDeps,
  sendCompose,
  type Target,
} from './reply'

const ME = 'did:plc:me'
const ALICE = 'did:plc:alice'
const OWNER = 'did:plc:owner'
const PP = 'tools.kryphocron.feed.postPrivate'

function postBy(did: string, rkey: string, over: Partial<PostView> = {}): PostView {
  return {
    uri: `at://${did}/app.bsky.feed.post/${rkey}`,
    cid: `cid-${rkey}`,
    author: {did, handle: `${rkey}.test`},
    record: {text: 'parent', createdAt: new Date().toISOString()},
    indexedAt: new Date().toISOString(),
    ...over,
  }
}

type Rel = {blocking?: string; blockedBy?: string; blockingByList?: string; blockedByList?: string}

/** Fake AppView: getRelationships answers from `rels`; `fail` throws. Records every call. */
function fakeAppview(rels: Record<string, Rel | 'missing'>, fail = false) {
  const calls: unknown[] = []
  const client = {
    async call(_method: unknown, params: {others?: string[]}) {
      calls.push(params)
      if (fail) throw new Error('down')
      return {
        relationships: (params.others ?? [])
          .filter((d) => rels[d] !== 'missing')
          .map((d) => ({$type: 'app.bsky.graph.defs#relationship', did: d, ...(rels[d] as Rel)})),
      }
    },
  } as unknown as Client
  return {client, calls}
}

/** Deps with a recording stand-in for the core post(). */
function deps(appview: Client, over: Partial<SendDeps> = {}) {
  const sent: Array<{target: Target; text: string}> = []
  const d: SendDeps = {
    clients: {did: ME, appviewClient: appview},
    canKryphocron: false,
    composeIsKryphocron: () => false,
    send: async (target, text) => {
      sent.push({target, text})
      return ['at://did:plc:me/app.bsky.feed.post/new']
    },
    ...over,
  }
  return {d, sent}
}

const replyTo = (rootUri: string, rootCid: string) => ({
  reply: {root: {uri: rootUri, cid: rootCid}, parent: {uri: rootUri, cid: rootCid}},
})

describe('reply rules', () => {
  it('checks the parent author only, never the thread owner or the viewer', () => {
    const root = postBy(OWNER, 'root')
    const parent = postBy(ALICE, 'p', {record: {text: 'x', createdAt: '', ...replyTo(root.uri, root.cid)}})
    expect(blockPairs(ME, parent)).toEqual([ALICE])
    expect(blockPairs(ME, root)).toEqual([OWNER])
    expect(blockPairs(ME, postBy(ME, 'mine'))).toEqual([])
  })

  it('sends nothing when the parent author is blocked', async () => {
    const {d, sent} = deps(fakeAppview({[ALICE]: {blockedBy: 'at://x'}}).client)
    await expect(sendCompose(d, {replyTo: postBy(ALICE, 'a')}, 'hi')).rejects.toThrow(BLOCKED_TEXT)
    expect(sent).toEqual([])
  })

  it('replies downthread when only the thread owner blocks', async () => {
    const root = postBy(OWNER, 'root')
    const parent = postBy(ALICE, 'p', {record: {text: 'x', createdAt: '', ...replyTo(root.uri, root.cid)}})
    const {d, sent} = deps(fakeAppview({[ALICE]: {}, [OWNER]: {blockedBy: 'at://x'}}).client)
    await sendCompose(d, {replyTo: parent}, 'hi')
    expect(sent).toHaveLength(1)
  })

  it('sends nothing when a list block exists with the parent author', async () => {
    const {d, sent} = deps(fakeAppview({[ALICE]: {blockingByList: 'at://list'}}).client)
    await expect(sendCompose(d, {replyTo: postBy(ALICE, 'a')}, 'hi')).rejects.toThrow(BLOCKED_TEXT)
    expect(sent).toEqual([])
  })

  it('sends nothing when the check cannot be made', async () => {
    const down = deps(fakeAppview({}, true).client)
    await expect(sendCompose(down.d, {replyTo: postBy(ALICE, 'a')}, 'hi')).rejects.toThrow(CHECK_FAILED_TEXT)
    const missing = deps(fakeAppview({[ALICE]: 'missing'}).client)
    await expect(sendCompose(missing.d, {replyTo: postBy(ALICE, 'a')}, 'hi')).rejects.toThrow(CHECK_FAILED_TEXT)
    expect(down.sent).toEqual([])
    expect(missing.sent).toEqual([])
  })

  it('refuses a kryphocron reply from a non-member, sending and asking nothing', async () => {
    const kp = postBy(ALICE, 'k', {uri: `at://${ALICE}/${PP}/k`})
    expect(replyBlockedReason(kp, false)).toBe(KRYPHOCRON_TEXT)
    const appview = fakeAppview({[ALICE]: {}})
    const {d, sent} = deps(appview.client)
    await expect(sendCompose(d, {replyTo: kp}, 'hi')).rejects.toThrow(KRYPHOCRON_TEXT)
    expect(appview.calls).toEqual([])
    expect(sent).toEqual([])
  })

  it('says why reply and quote are closed: limits, blocks, quotes off', () => {
    const open = postBy(ALICE, 'o')
    expect(replyBlockedReason(open, true)).toBeUndefined()
    expect(quoteBlockedReason(open)).toBeUndefined()
    expect(replyBlockedReason(postBy(ALICE, 'l', {viewer: {replyDisabled: true}}), true)).toMatch(/limits who can reply/)
    expect(replyBlockedReason(postBy(ALICE, 'b', {author: {did: ALICE, handle: 'a.test', viewer: {blocking: 'at://x'}}} as never), true)).toMatch(/blocked this account/)
    expect(replyBlockedReason(postBy(ALICE, 'c', {author: {did: ALICE, handle: 'a.test', viewer: {blockedBy: true}}} as never), true)).toMatch(/blocked you/)
    expect(quoteBlockedReason(postBy(ALICE, 'q', {viewer: {embeddingDisabled: true}} as never))).toMatch(/turned off quotes/)
  })

  it('treats a reply anywhere in a kryphocron thread as kryphocron', () => {
    const parent = postBy(ALICE, 'p', {record: {text: 'x', createdAt: '', ...replyTo(`at://${OWNER}/${PP}/r`, 'c')}})
    expect(replyBlockedReason(parent, false)).toBe(KRYPHOCRON_TEXT)
    expect(replyBlockedReason(parent, true)).toBeUndefined()
  })

  it("hands a member's kryphocron reply to the kryphocron path without the public check", async () => {
    const kp = postBy(ALICE, 'k', {uri: `at://${ALICE}/${PP}/k`})
    const appview = fakeAppview({[ALICE]: {blockedBy: 'at://x'}})
    const {d, sent} = deps(appview.client, {canKryphocron: true})
    await sendCompose(d, {replyTo: kp}, 'hi')
    expect(appview.calls).toEqual([])
    expect(sent).toHaveLength(1)
  })

  it('sends a clear public reply once', async () => {
    const root = postBy(OWNER, 'root')
    const parent = postBy(ALICE, 'p', {record: {text: 'x', createdAt: '', ...replyTo(root.uri, root.cid)}})
    const {d, sent} = deps(fakeAppview({[ALICE]: {}, [OWNER]: {}}).client)
    await sendCompose(d, {replyTo: parent}, 'hello')
    expect(sent).toEqual([{target: {replyTo: parent}, text: 'hello'}])
  })

  it('skips the check for a reply to your own post in your own thread', async () => {
    const appview = fakeAppview({})
    const {d, sent} = deps(appview.client)
    await sendCompose(d, {replyTo: postBy(ME, 'mine')}, 'note')
    expect(appview.calls).toEqual([])
    expect(sent).toHaveLength(1)
  })

  it('sends a new post with no check at all', async () => {
    const appview = fakeAppview({})
    const {d, sent} = deps(appview.client)
    await sendCompose(d, {}, 'hello world')
    expect(appview.calls).toEqual([])
    expect(sent).toHaveLength(1)
  })
})
