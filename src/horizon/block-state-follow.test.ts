import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {blockAnswer, connectBlockState, resetBlockStates, setFollowCheck} from '#/horizon/blocks/state'

const ME = 'did:plc:reader'
const LIST = {uri: 'at://did:plc:owner/app.bsky.graph.list/mods', name: 'Mods'}

/* prism says: the reader blocks every account through a list, and every account blocks the reader through one. */
beforeEach(() => {
  connectBlockState({
    serves: () => true,
    fetchStates: async (_pds, others) => others.map((did) => ({did, blocking: {lists: [LIST]}, blockedBy: {lists: [LIST]}})),
  })
})

afterEach(() => {
  resetBlockStates()
  setFollowCheck(undefined)
})

const answer = (viewers: Record<string, Record<string, unknown>>) =>
  new Response(JSON.stringify({profiles: Object.entries(viewers).map(([did, viewer]) => ({did, handle: `${did.slice(8)}.test`, viewer}))}), {
    headers: {'content-type': 'application/json'},
  })

async function viewersAfter(viewers: Record<string, Record<string, unknown>>) {
  const res = await blockAnswer(ME, {} as never, answer(viewers))
  const body = (await res.json()) as {profiles: {did: string; viewer: Record<string, unknown>}[]}
  return Object.fromEntries(body.profiles.map((p) => [p.did, p.viewer]))
}

describe('prism’s list blocks never apply across a follow', () => {
  it('keeps both list blocks for a stranger', async () => {
    const v = await viewersAfter({'did:plc:stranger': {}})
    expect(v['did:plc:stranger'].blockingByList).toBeDefined()
    expect(v['did:plc:stranger'].blockedBy).toBe(true)
  })

  it('lifts the reader’s list block of someone they follow', async () => {
    const v = await viewersAfter({'did:plc:friend': {following: 'at://did:plc:reader/app.bsky.graph.follow/1'}})
    expect(v['did:plc:friend'].blockingByList).toBeUndefined()
    expect(v['did:plc:friend'].blocking).toBeUndefined()
  })

  it('lifts their list block of the reader while they follow the reader', async () => {
    const v = await viewersAfter({'did:plc:fan': {followedBy: 'at://did:plc:fan/app.bsky.graph.follow/1'}})
    expect(v['did:plc:fan'].blockedBy).toBeUndefined()
    expect(v['did:plc:fan'].blockingByList).toBeDefined()
  })

  it('counts a follow known here (an Umbrae follow) too', async () => {
    setFollowCheck((_viewer, other) => other === 'did:plc:quiet')
    const v = await viewersAfter({'did:plc:quiet': {}})
    expect(v['did:plc:quiet'].blockingByList).toBeUndefined()
  })
})
