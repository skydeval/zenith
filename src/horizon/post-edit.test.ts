import {describe, expect, it, vi} from 'vitest'

import {EDIT_WINDOW_MS, editTimeLeft, savePostEdit} from './post-edit'

const ME = 'did:plc:aaaa'
const URI = `at://${ME}/app.bsky.feed.post/3kabc`
const post = (over: Record<string, unknown> = {}) =>
  ({uri: URI, cid: 'cid-1', indexedAt: new Date(1_000_000).toISOString(), record: {text: 'hello', createdAt: new Date(1_000_000).toISOString()}, author: {did: ME, handle: 'a.test'}, ...over}) as never

describe('editTimeLeft', () => {
  it('counts down five minutes from indexing, for your own public post', () => {
    expect(editTimeLeft(post(), ME, 1_000_000 + 60_000)).toBe(EDIT_WINDOW_MS - 60_000)
  })
  it('is 0 once edited, too late, not yours, or not public', () => {
    expect(editTimeLeft(post({editedAt: 'x'}), ME, 1_000_000)).toBe(0)
    expect(editTimeLeft(post(), ME, 1_000_000 + EDIT_WINDOW_MS + 1)).toBe(0)
    expect(editTimeLeft(post(), 'did:plc:other', 1_000_000)).toBe(0)
    expect(editTimeLeft(post({uri: `at://${ME}/app.nearhorizon.private.post/3k`}), ME, 1_000_000)).toBe(0)
  })
})

describe('savePostEdit', () => {
  it('changes only text, facets and alt text, and writes against the version read', async () => {
    const original = {
      $type: 'app.bsky.feed.post',
      text: 'hello',
      createdAt: '2026-12-05T00:00:00.000Z',
      langs: ['en'],
      reply: {root: {uri: 'at://x/app.bsky.feed.post/r', cid: 'r'}, parent: {uri: 'at://x/app.bsky.feed.post/p', cid: 'p'}},
      embed: {$type: 'app.bsky.embed.images', images: [{alt: 'old', image: {ref: 'blob'}, aspectRatio: {width: 1, height: 1}}]},
    }
    const calls: {method: string; input: Record<string, unknown>}[] = []
    const pdsClient = {
      call: vi.fn(async (method: {$type?: string; nsid?: string} | unknown, input: Record<string, unknown>) => {
        const name = JSON.stringify(method).includes('putRecord') || 'record' in input ? 'put' : 'get'
        calls.push({method: name, input})
        return name === 'get' ? {value: structuredClone(original), cid: 'cid-1'} : {cid: 'cid-2'}
      }),
    }
    const appviewClient = {}
    const out = await savePostEdit({pdsClient, appviewClient} as never, post(), {text: 'hello there https://example.com', alts: ['new alt']})
    const put = calls.find((c) => c.method === 'put')!.input as {record: Record<string, unknown>; swapRecord: string}
    expect(put.swapRecord).toBe('cid-1')
    expect(put.record.text).toBe('hello there https://example.com')
    expect((put.record.facets as unknown[]).length).toBe(1)
    expect(put.record.createdAt).toBe(original.createdAt)
    expect(put.record.reply).toEqual(original.reply)
    expect(put.record.langs).toEqual(['en'])
    const img = (put.record.embed as {images: {alt: string; image: unknown; aspectRatio: unknown}[]}).images[0]!
    expect(img.alt).toBe('new alt')
    expect(img.image).toEqual({ref: 'blob'})
    expect(img.aspectRatio).toEqual({width: 1, height: 1})
    expect(out.cid).toBe('cid-2')
  })

  it('refuses when the post changed since it was opened', async () => {
    const pdsClient = {call: vi.fn(async () => ({value: {text: 'x', createdAt: 'y'}, cid: 'cid-other'}))}
    await expect(savePostEdit({pdsClient, appviewClient: {}} as never, post(), {text: 'new', alts: []})).rejects.toMatchObject({reason: 'changed'})
  })
})
