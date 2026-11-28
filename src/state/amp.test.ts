import {describe, expect, it} from 'vitest'

import {decideAmp} from './amp'

describe('who gets the music player', () => {
  it('follows prism once prism answers', () => {
    expect(decideAmp('prism', ['amp'], false, false)).toBe(true)
    expect(decideAmp('prism', [], false, false)).toBe(false)
    expect(decideAmp('prism', [], true, true)).toBe(true)
    expect(decideAmp('prism', ['amp'], true, false)).toBe(false)
  })
  it('stays open while prism has never answered', () => {
    expect(decideAmp('prism', undefined, false, false)).toBe(true)
    expect(decideAmp('prism', undefined, true, false)).toBe(true)
  })
  it('on and off decide alone', () => {
    expect(decideAmp('on', [], true, false)).toBe(true)
    expect(decideAmp('off', ['amp'], true, true)).toBe(false)
  })
})
