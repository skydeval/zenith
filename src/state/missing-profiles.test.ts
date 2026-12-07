import {afterEach, describe, expect, it, vi} from 'vitest'

import {recovered} from './missing-profiles'

const answer = (body: unknown, ok = true) => ({ok, json: async () => body}) as Response

describe('names found again for missing.invalid', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('takes a gone account’s last handle from the identity directory', async () => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.startsWith('https://public.api.bsky.app') ? answer({error: 'AccountDeactivated'}, false) : answer([{operation: {alsoKnownAs: ['at://old.example.com']}}, {operation: {alsoKnownAs: ['at://last.example.com']}}]),
    )
    const p = {did: 'did:plc:gone', handle: 'missing.invalid'}
    expect(recovered(p).handle).toBe('missing.invalid')
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
    expect(recovered(p).handle).toBe('last.example.com')
  })

  it('takes a blocked account’s name and picture from its signed-out profile', async () => {
    vi.stubGlobal('fetch', async () => answer({handle: 'blocked.example.com', displayName: 'Blocked', avatar: 'https://example.com/a.jpg'}))
    const p = {did: 'did:plc:blocked', handle: 'missing.invalid'}
    recovered(p)
    await new Promise((r) => setTimeout(r, 0))
    expect(recovered(p)).toMatchObject({handle: 'blocked.example.com', displayName: 'Blocked', avatar: 'https://example.com/a.jpg'})
  })

  it('leaves a known handle alone', () => {
    const p = {did: 'did:plc:fine', handle: 'fine.example.com'}
    expect(recovered(p)).toBe(p)
  })
})
