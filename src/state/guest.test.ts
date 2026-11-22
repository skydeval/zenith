import {afterEach, describe, expect, it} from 'vitest'

import {needAccount, setGuest, setSignInOpen, signInOpen} from './guest'
import {combineSaved} from './saved-feeds'

describe('signed out', () => {
  afterEach(() => {
    setGuest(false)
    setSignInOpen(false)
  })

  it('lets account actions through when signed in', () => {
    expect(needAccount()).toBe(true)
    expect(signInOpen()).toBe(false)
  })

  it('opens sign-in instead of acting when signed out', () => {
    setGuest(true)
    expect(needAccount()).toBe(false)
    expect(signInOpen()).toBe(true)
  })

  it('has no Following feed without an account', () => {
    const uri = 'at://did:plc:x/app.bsky.feed.generator/d'
    const meta = new Map([[uri, {name: 'Discover'}]]) as never
    const saved = [{id: 'd', type: 'feed' as const, value: uri, pinned: true}]
    expect(combineSaved(saved, meta, true).map((f) => f.name)).toEqual(['Discover'])
    expect(combineSaved(saved, meta).map((f) => f.name)).toEqual(['Following', 'Discover'])
  })
})
