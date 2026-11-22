import {describe, expect, it} from 'vitest'

import {ALPHABETS, plainLetters, toAlphabet} from './fancy-letters'

describe('fancy letters', () => {
  it('writes each alphabet and turns it back to plain', () => {
    expect(toAlphabet('Hi 42', 'double')).toBe('ℍ𝕚 𝟜𝟚')
    expect(toAlphabet('Hello', 'bubble')).toBe('Ⓗⓔⓛⓛⓞ')
    expect(toAlphabet('Hello', 'smallcaps')).toBe('ʜᴇʟʟᴏ')
    expect(toAlphabet('ab', 'wide')).toBe('ａｂ')
    for (const a of ALPHABETS) {
      if (a.id === 'smallcaps' || a.id === 'upsidedown') continue
      expect(plainLetters(toAlphabet('Quick Fox 9', a.id))).toBe('Quick Fox 9')
    }
  })

  it('switches between alphabets without stacking them', () => {
    expect(toAlphabet(toAlphabet('fox', 'script'), 'mono')).toBe(toAlphabet('fox', 'mono'))
  })

  it('turns text upside down, reading backwards', () => {
    expect(toAlphabet('hey!', 'upsidedown')).toBe('¡ʎǝɥ')
  })

  it('shows each alphabet’s name in itself', () => {
    expect(ALPHABETS.find((a) => a.id === 'bubble')!.sample).toBe('Ⓑⓤⓑⓑⓛⓔ')
  })
})
