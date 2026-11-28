import {describe, expect, it} from 'vitest'

import {decideAmp} from './amp'

describe('who gets the music player', () => {
  it('follows prism once prism answers', () => {
    expect(decideAmp('prism', ['amp'], false, false, false)).toBe(true)
    expect(decideAmp('prism', [], false, false, false)).toBe(false)
    expect(decideAmp('prism', [], true, true, false)).toBe(true)
    expect(decideAmp('prism', ['amp'], true, false, true)).toBe(false)
  })
  it('gives it to members only until prism answers', () => {
    expect(decideAmp('prism', undefined, true, false, true)).toBe(true)
    expect(decideAmp('prism', undefined, true, false, false)).toBe(false)
    expect(decideAmp('prism', undefined, false, false, false)).toBe(false)
  })
  it('lets a listed account in before the public answer comes', () => {
    expect(decideAmp('prism', undefined, true, true, false)).toBe(true)
  })
  it('on and off decide alone', () => {
    expect(decideAmp('on', [], true, false, false)).toBe(true)
    expect(decideAmp('off', ['amp'], true, true, true)).toBe(false)
  })
})
