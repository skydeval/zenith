import {beforeEach, describe, expect, it, vi} from 'vitest'

/*
 * Private accounts' writes: a Private account's own likes go into its
 * space, likes of a Private account's post go into that owner's space, an
 * ordinary account's like of a public post stays public, and when being
 * Private can't be checked, nothing is written.
 */

const fake = vi.hoisted(() => ({
  ownDeclaration: undefined as unknown,
  ownFails: false,
  privateOwners: new Set<string>(),
  writes: [] as {space: string; repo: string; collection: string; record: {subject?: {uri: string}}}[],
}))

vi.mock('#/horizon/umbrae/private-account', () => ({
  getOwnPrivateDeclaration: async () => {
    if (fake.ownFails) throw new Error('offline')
    return fake.ownDeclaration
  },
  getPrivateDeclaration: async (did: string) => (fake.privateOwners.has(did) ? {servingApp: 'did:web:app#umbrae_app', createdAt: ''} : undefined),
  getPrivateRecords: async () => [],
}))
vi.mock('#/horizon/umbrae/protocol', () => ({
  createSpaceRecord: async (_pds: unknown, w: (typeof fake.writes)[number]) => {
    fake.writes.push(w)
    return {cid: 'bafy'}
  },
  deleteSpaceRecord: async () => {},
}))

import {interactPrivately, isPrivateSpaceRecord, setOwnPrivate} from '#/horizon/umbrae/private-writes'

const pds = (did: string) => ({assertDid: did}) as never
const OWNER = 'did:plc:owneraaaaaaaaaaaaaaaaaaa'
const READER = 'did:plc:readeraaaaaaaaaaaaaaaaaa'
const PUBLIC_POST = {uri: 'at://did:plc:someoneaaaaaaaaaaaaaaaaa/app.bsky.feed.post/3n3jaaaaaaaa2', cid: 'bafy'}
const inside = (author: string) => `at:space/${OWNER}/tools.umbrae.private/self/${author}/app.bsky.feed.post/3n3jbbbbbbbb2`

beforeEach(() => {
  fake.ownDeclaration = undefined
  fake.ownFails = false
  fake.privateOwners = new Set([OWNER])
  fake.writes = []
  setOwnPrivate(OWNER, false)
  setOwnPrivate(READER, false)
})

describe('interactPrivately', () => {
  it('leaves an ordinary account’s like of a public post to the public write', async () => {
    expect(await interactPrivately(pds(READER), 'like', PUBLIC_POST)).toBeUndefined()
    expect(fake.writes).toEqual([])
  })

  it('puts a Private account’s own like into its space', async () => {
    setOwnPrivate(OWNER, true)
    const uri = await interactPrivately(pds(OWNER), 'like', PUBLIC_POST)
    expect(uri).toMatch(new RegExp(`^at:space/${OWNER}/tools.umbrae.private/self/${OWNER}/app.bsky.feed.like/`))
    expect(fake.writes[0]).toMatchObject({space: `at:space/${OWNER}/tools.umbrae.private/self`, repo: OWNER, collection: 'app.bsky.feed.like'})
  })

  it('puts a like of a Private account’s post into its owner’s space, in the liker’s repo', async () => {
    const subject = {uri: inside(OWNER), cid: 'bafy'}
    await interactPrivately(pds(READER), 'like', subject)
    expect(fake.writes[0]).toMatchObject({space: `at:space/${OWNER}/tools.umbrae.private/self`, repo: READER})
    expect(fake.writes[0]!.record.subject!.uri).toBe(inside(OWNER))
  })

  it('names a Private post opened by its public address by its space form', async () => {
    await interactPrivately(pds(READER), 'repost', {uri: `at://${OWNER}/app.bsky.feed.post/3n3jbbbbbbbb2`, cid: 'bafy'})
    expect(fake.writes[0]!.record.subject!.uri).toBe(inside(OWNER))
  })

  it('writes nothing, public or private, when being Private can’t be checked', async () => {
    fake.ownFails = true
    const fresh = 'did:plc:freshaaaaaaaaaaaaaaaaaaa'
    await expect(interactPrivately(pds(fresh), 'like', PUBLIC_POST)).rejects.toThrow()
    expect(fake.writes).toEqual([])
  })
})

describe('isPrivateSpaceRecord', () => {
  it('knows a Private space’s records from public and Umbrae ones', () => {
    expect(isPrivateSpaceRecord(inside(READER))).toBe(true)
    expect(isPrivateSpaceRecord(PUBLIC_POST.uri)).toBe(false)
    expect(isPrivateSpaceRecord(`at:space/${OWNER}/tools.umbrae.space/followers/${OWNER}/tools.umbrae.post/3n3jbbbbbbbb2`)).toBe(false)
  })
})
