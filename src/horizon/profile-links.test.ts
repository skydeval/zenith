import {describe, expect, it} from 'vitest'

import {writeLinks} from './profile-links'

/* A PDS that records what was written, answering each write with a new ref. */
function fakePds() {
  const calls: string[] = []
  let n = 0
  const ref = () => ({uri: `at://did:plc:me/app.bsky.actor.link/new${++n}`, cid: `cid${n}`})
  const pds = {
    put: async (_: unknown, rec: {url: string}, o: {rkey: string}) => (calls.push(`put ${o.rkey} ${rec.url}`), ref()),
    create: async (_: unknown, rec: {url: string}) => (calls.push(`create ${rec.url}`), ref()),
    delete: async (_: unknown, o: {rkey: string}) => void calls.push(`delete ${o.rkey}`),
  }
  return {pds: pds as never, calls}
}

const a = {url: 'https://a.test/', uri: 'at://did:plc:me/app.bsky.actor.link/a', cid: 'ca'}
const b = {url: 'https://b.test/', uri: 'at://did:plc:me/app.bsky.actor.link/b', cid: 'cb'}

describe('writeLinks', () => {
  it('keeps unchanged links, rewrites edited ones, creates new ones and deletes removed ones', async () => {
    const {pds, calls} = fakePds()
    const {refs, deleteRemoved} = await writeLinks(pds, 'did:plc:me', [{...a}, {...a, url: 'https://a2.test/', uri: undefined, cid: undefined}, {...b, title: 'B'}], [a, b, {url: 'https://c.test/', uri: 'at://did:plc:me/app.bsky.actor.link/c', cid: 'cc'}])
    expect(refs[0]).toEqual({uri: a.uri, cid: 'ca'})
    expect(calls).toContain('create https://a2.test/')
    expect(calls).toContain('put b https://b.test/')
    expect(calls.some((c) => c.startsWith('delete'))).toBe(false)
    await deleteRemoved()
    expect(calls).toContain('delete c')
    expect(calls).not.toContain('delete a')
  })
})
