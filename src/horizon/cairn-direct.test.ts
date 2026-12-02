import {beforeEach, describe, expect, it} from 'vitest'

import {labelerServiceOrigin, resetCairnDirectForTests, runsOnCairn} from './cairn-direct'

const CAIRN = 'https://cairn.test'
const doc = (endpoint: string) => ({service: [{id: '#atproto_pds', serviceEndpoint: 'https://pds.test'}, {id: '#atproto_labeler', type: 'AtprotoLabeler', serviceEndpoint: endpoint}]})

/* A fetch answering cairn's list (or 404 when `listed` is undefined) and DID documents. */
function fake(listed: unknown, docs: Record<string, unknown> = {}) {
  const asked: string[] = []
  const fetchImpl = (async (url: string) => {
    asked.push(url)
    if (url.endsWith('/xrpc/tools.cairn.instance.listLabelers')) {
      return listed === undefined ? new Response('{"error":"MethodNotImplemented"}', {status: 404}) : new Response(JSON.stringify(listed))
    }
    const d = docs[url]
    return d ? new Response(JSON.stringify(d)) : new Response('{}', {status: 404})
  }) as unknown as typeof fetch
  return {fetchImpl, asked}
}

beforeEach(() => resetCairnDirectForTests())

describe('labelerServiceOrigin', () => {
  it('reads the labeler service, not the PDS', () => {
    expect(labelerServiceOrigin(doc('https://cairn.test/'))).toBe(CAIRN)
  })
  it('is undefined without one', () => {
    expect(labelerServiceOrigin({service: [{id: '#atproto_pds', serviceEndpoint: 'https://cairn.test'}]})).toBeUndefined()
    expect(labelerServiceOrigin(null)).toBeUndefined()
  })
})

describe('runsOnCairn with cairn listing its labelers', () => {
  it('is yes only for a moderation labeler in the list, and reads no DID document', async () => {
    const {fetchImpl, asked} = fake({labelers: [{did: 'did:plc:mod', kind: 'moderation', reporting: 'anyone'}, {did: 'did:plc:labels', kind: 'labels', reporting: 'anyone'}]})
    expect(await runsOnCairn('did:plc:mod', {fetchImpl, cairn: CAIRN})).toBe(true)
    expect(await runsOnCairn('did:plc:labels', {fetchImpl, cairn: CAIRN})).toBe(false)
    expect(await runsOnCairn('did:plc:elsewhere', {fetchImpl, cairn: CAIRN})).toBe(false)
    expect(asked.filter((u) => !u.includes('listLabelers'))).toEqual([])
    /* Asked once, then kept. */
    expect(asked.filter((u) => u.includes('listLabelers')).length).toBe(1)
  })
})

describe('runsOnCairn before cairn lists its labelers', () => {
  it('falls back to the labeler service in the DID document', async () => {
    const {fetchImpl} = fake(undefined, {
      'https://plc.directory/did:plc:one': doc('https://cairn.test'),
      'https://plc.directory/did:plc:two': doc('https://ozone.elsewhere.test'),
      'https://cairn.test/.well-known/did.json': doc('https://cairn.test'),
    })
    expect(await runsOnCairn('did:plc:one', {fetchImpl, cairn: CAIRN})).toBe(true)
    expect(await runsOnCairn('did:plc:two', {fetchImpl, cairn: CAIRN})).toBe(false)
    expect(await runsOnCairn('did:web:cairn.test', {fetchImpl, cairn: CAIRN})).toBe(true)
    expect(await runsOnCairn('did:plc:missing', {fetchImpl, cairn: CAIRN})).toBe(false)
    expect(await runsOnCairn('did:key:z', {fetchImpl, cairn: CAIRN})).toBe(false)
  })
  it('is no without cairn', async () => {
    const {fetchImpl} = fake({labelers: [{did: 'did:plc:mod', kind: 'moderation'}]})
    expect(await runsOnCairn('did:plc:mod', {fetchImpl, cairn: undefined})).toBe(false)
  })
})
