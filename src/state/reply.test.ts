import {type Client} from '@atproto/lex'
import {post as postAction} from '@bsky/sdk'
import {describe, expect, it} from 'vitest'

import type {PostView} from '../types'
import {
  BLOCKED_TEXT,
  blockPairs,
  CHECK_FAILED_TEXT,
  KRYPHOCRON_TEXT,
  replyBlockedReason,
  sendPublicReply,
} from './reply'

const ME = 'did:plc:me'
const ALICE = 'did:plc:alice'
const OWNER = 'did:plc:owner'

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
    async call(_method: unknown, params: {others?: string[]; handle?: string}) {
      calls.push(params)
      if (fail) throw new Error('down')
      if (params.handle) return {did: 'did:plc:mentioned'}
      return {
        relationships: (params.others ?? [])
          .filter((d) => rels[d] !== 'missing')
          .map((d) => ({$type: 'app.bsky.graph.defs#relationship', did: d, ...(rels[d] as Rel)})),
      }
    },
  } as unknown as Client
  return {client, calls}
}

function fakePds() {
  const writes: Array<{action: unknown; input: Record<string, unknown>}> = []
  const client = {
    async call(action: unknown, input: Record<string, unknown>) {
      writes.push({action, input})
      return {uri: `at://${ME}/app.bsky.feed.post/new`, cid: 'cid-new'}
    },
  } as unknown as Client
  return {client, writes}
}

const replyTo = (rootUri: string, rootCid: string) => ({
  reply: {root: {uri: rootUri, cid: rootCid}, parent: {uri: rootUri, cid: rootCid}},
})

describe('reply block check', () => {
  it('checks the parent author and the thread owner, never the viewer', () => {
    const root = postBy(OWNER, 'root')
    const parent = postBy(ALICE, 'p', {record: {text: 'x', createdAt: '', ...replyTo(root.uri, root.cid)}})
    expect(blockPairs(ME, parent).sort()).toEqual([ALICE, OWNER].sort())
    expect(blockPairs(ME, postBy(ME, 'mine'))).toEqual([])
  })

  it('writes nothing when the parent author is blocked', async () => {
    const appview = fakeAppview({[ALICE]: {blockedBy: 'at://x'}})
    const pds = fakePds()
    await expect(sendPublicReply({did: ME, appviewClient: appview.client, pdsClient: pds.client}, postBy(ALICE, 'a'), 'hi')).rejects.toThrow(
      BLOCKED_TEXT,
    )
    expect(pds.writes).toEqual([])
  })

  it('writes nothing when a list block exists with the thread owner', async () => {
    const root = postBy(OWNER, 'root')
    const parent = postBy(ALICE, 'p', {record: {text: 'x', createdAt: '', ...replyTo(root.uri, root.cid)}})
    const appview = fakeAppview({[ALICE]: {}, [OWNER]: {blockingByList: 'at://list'}})
    const pds = fakePds()
    await expect(sendPublicReply({did: ME, appviewClient: appview.client, pdsClient: pds.client}, parent, 'hi')).rejects.toThrow(BLOCKED_TEXT)
    expect(pds.writes).toEqual([])
  })

  it('writes nothing when the check cannot be made', async () => {
    const pds = fakePds()
    const down = fakeAppview({}, true)
    await expect(sendPublicReply({did: ME, appviewClient: down.client, pdsClient: pds.client}, postBy(ALICE, 'a'), 'hi')).rejects.toThrow(
      CHECK_FAILED_TEXT,
    )
    const missing = fakeAppview({[ALICE]: 'missing'})
    await expect(sendPublicReply({did: ME, appviewClient: missing.client, pdsClient: pds.client}, postBy(ALICE, 'a'), 'hi')).rejects.toThrow(
      CHECK_FAILED_TEXT,
    )
    expect(pds.writes).toEqual([])
  })

  it('never sends a public reply to a kryphocron post, and asks nothing', async () => {
    const kp = postBy(ALICE, 'k', {uri: `at://${ALICE}/tools.kryphocron.feed.postPrivate/k`})
    expect(replyBlockedReason(kp)).toBe(KRYPHOCRON_TEXT)
    const appview = fakeAppview({[ALICE]: {}})
    const pds = fakePds()
    await expect(sendPublicReply({did: ME, appviewClient: appview.client, pdsClient: pds.client}, kp, 'hi')).rejects.toThrow(KRYPHOCRON_TEXT)
    expect(appview.calls).toEqual([])
    expect(pds.writes).toEqual([])
  })

  it('refuses a reply in a kryphocron thread even when the parent is public', () => {
    const parent = postBy(ALICE, 'p', {
      record: {text: 'x', createdAt: '', ...replyTo(`at://${OWNER}/tools.kryphocron.feed.postPrivate/r`, 'c')},
    })
    expect(replyBlockedReason(parent)).toBe(KRYPHOCRON_TEXT)
  })

  it('writes one post with the thread root and parent when clear', async () => {
    const root = postBy(OWNER, 'root')
    const parent = postBy(ALICE, 'p', {record: {text: 'x', createdAt: '', ...replyTo(root.uri, root.cid)}})
    const appview = fakeAppview({[ALICE]: {}, [OWNER]: {}})
    const pds = fakePds()
    const res = await sendPublicReply({did: ME, appviewClient: appview.client, pdsClient: pds.client}, parent, '  hello there  ')
    expect(res.uri).toBe(`at://${ME}/app.bsky.feed.post/new`)
    expect(pds.writes).toHaveLength(1)
    expect(pds.writes[0]!.action).toBe(postAction)
    expect(pds.writes[0]!.input.text).toBe('hello there')
    expect(pds.writes[0]!.input.reply).toEqual({
      root: {uri: root.uri, cid: root.cid},
      parent: {uri: parent.uri, cid: parent.cid},
    })
  })

  it('skips the check for a reply to your own post in your own thread', async () => {
    const appview = fakeAppview({})
    const pds = fakePds()
    await sendPublicReply({did: ME, appviewClient: appview.client, pdsClient: pds.client}, postBy(ME, 'mine'), 'note')
    expect(appview.calls).toEqual([])
    expect(pds.writes).toHaveLength(1)
  })
})
