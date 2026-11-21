import {describe, expect, it} from 'vitest'

import {readInteraction, setQuoteDetached, setReplyHidden, writeInteraction} from './gates'

/* A PDS holding records by collection/rkey; getRecord of a missing one says RecordNotFound. */
function fakePds(start: Record<string, unknown> = {}) {
  const records = new Map(Object.entries(start))
  const writes: Array<{collection: string; rkey: string; record: Record<string, unknown>}> = []
  const pds = {
    async call(_m: unknown, input: {collection: string; rkey: string; record?: Record<string, unknown>}) {
      const key = `${input.collection}/${input.rkey}`
      if (input.record) {
        writes.push({collection: input.collection, rkey: input.rkey, record: input.record})
        records.set(key, input.record)
        return {}
      }
      if (!records.has(key)) throw Object.assign(new Error('Could not locate record'), {error: 'RecordNotFound'})
      return {value: records.get(key)}
    },
  }
  return {pds: pds as never, writes}
}

const ROOT = 'at://did:plc:me/app.bsky.feed.post/root'
const REPLY = 'at://did:plc:x/app.bsky.feed.post/r1'

describe('hiding a reply for everyone', () => {
  it('makes a threadgate holding the reply when there is none', async () => {
    const f = fakePds()
    await setReplyHidden(f.pds, 'did:plc:me', ROOT, REPLY, true)
    expect(f.writes).toHaveLength(1)
    expect(f.writes[0]!.collection).toBe('app.bsky.feed.threadgate')
    expect(f.writes[0]!.rkey).toBe('root')
    expect(f.writes[0]!.record.hiddenReplies).toEqual([REPLY])
  })

  it('keeps who can reply when it hides, and takes the reply out when shown', async () => {
    const allow = [{$type: 'app.bsky.feed.threadgate#followingRule'}]
    const f = fakePds({'app.bsky.feed.threadgate/root': {$type: 'app.bsky.feed.threadgate', post: ROOT, allow, hiddenReplies: [], createdAt: '2026-01-01T00:00:00Z'}})
    await setReplyHidden(f.pds, 'did:plc:me', ROOT, REPLY, true)
    expect(f.writes[0]!.record.allow).toEqual(allow)
    expect(f.writes[0]!.record.hiddenReplies).toEqual([REPLY])
    await setReplyHidden(f.pds, 'did:plc:me', ROOT, REPLY, false)
    expect(f.writes[1]!.record.hiddenReplies).toEqual([])
    expect(f.writes[1]!.record.allow).toEqual(allow)
  })

  it('writes nothing to show a reply in a thread with no gate', async () => {
    const f = fakePds()
    await setReplyHidden(f.pds, 'did:plc:me', ROOT, REPLY, false)
    expect(f.writes).toEqual([])
  })
})

describe('detaching a quote', () => {
  const QUOTING = 'at://did:plc:x/app.bsky.feed.post/q1'
  it('adds the quoting post to your post’s postgate, keeping quotes off', async () => {
    const off = [{$type: 'app.bsky.feed.postgate#disableRule'}]
    const f = fakePds({'app.bsky.feed.postgate/root': {$type: 'app.bsky.feed.postgate', post: ROOT, embeddingRules: off, detachedEmbeddingUris: [], createdAt: '2026-01-01T00:00:00Z'}})
    await setQuoteDetached(f.pds, 'did:plc:me', ROOT, QUOTING, true)
    expect(f.writes[0]!.collection).toBe('app.bsky.feed.postgate')
    expect(f.writes[0]!.record.detachedEmbeddingUris).toEqual([QUOTING])
    expect(f.writes[0]!.record.embeddingRules).toEqual(off)
    await setQuoteDetached(f.pds, 'did:plc:me', ROOT, QUOTING, false)
    expect(f.writes[1]!.record.detachedEmbeddingUris).toEqual([])
  })
})

describe('a post’s interaction settings', () => {
  it('reads no gates as anyone and quotes on', async () => {
    const f = fakePds()
    expect(await readInteraction(f.pds, ROOT)).toEqual({allow: [{type: 'everybody'}], quotes: true})
  })

  it('keeps hidden replies and detached quotes when saving', async () => {
    const f = fakePds({
      'app.bsky.feed.threadgate/root': {$type: 'app.bsky.feed.threadgate', post: ROOT, hiddenReplies: [REPLY], createdAt: '2026-01-01T00:00:00Z'},
      'app.bsky.feed.postgate/root': {$type: 'app.bsky.feed.postgate', post: ROOT, detachedEmbeddingUris: ['at://q'], embeddingRules: [], createdAt: '2026-01-01T00:00:00Z'},
    })
    await writeInteraction(f.pds, 'did:plc:me', ROOT, [{type: 'nobody'}], false)
    const tg = f.writes.find((w) => w.collection === 'app.bsky.feed.threadgate')!.record
    const pg = f.writes.find((w) => w.collection === 'app.bsky.feed.postgate')!.record
    expect(tg.hiddenReplies).toEqual([REPLY])
    expect(tg.allow).toEqual([])
    expect(pg.detachedEmbeddingUris).toEqual(['at://q'])
    expect(pg.embeddingRules).toEqual([{$type: 'app.bsky.feed.postgate#disableRule'}])
    expect(await readInteraction(f.pds, ROOT)).toEqual({allow: [{type: 'nobody'}], quotes: false})
  })

  it('saves only the quote setting for a reply', async () => {
    const f = fakePds()
    await writeInteraction(f.pds, 'did:plc:me', ROOT, undefined, false)
    expect(f.writes.map((w) => w.collection)).toEqual(['app.bsky.feed.postgate'])
  })
})
