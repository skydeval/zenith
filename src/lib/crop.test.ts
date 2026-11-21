import {describe, expect, it} from 'vitest'

import {sourceRect} from './crop'

describe('profile image framing', () => {
  it('takes the largest square from a wide image, centred', () => {
    expect(sourceRect(2000, 1000, 1, {zoom: 1, x: 0.5, y: 0.5})).toEqual({sx: 500, sy: 0, sw: 1000, sh: 1000})
  })

  it('takes a 3:1 band from a tall image, and moves it', () => {
    const r = sourceRect(900, 1200, 3, {zoom: 1, x: 0.5, y: 0})
    expect(r).toEqual({sx: 0, sy: 0, sw: 900, sh: 300})
    expect(sourceRect(900, 1200, 3, {zoom: 1, x: 0.5, y: 1}).sy).toBe(900)
  })

  it('zooms in, within bounds', () => {
    const r = sourceRect(1000, 1000, 1, {zoom: 2, x: 1, y: 0})
    expect(r).toEqual({sx: 500, sy: 0, sw: 500, sh: 500})
    expect(sourceRect(1000, 1000, 1, {zoom: 9, x: 2, y: -1})).toEqual({sx: 750, sy: 0, sw: 250, sh: 250})
  })
})
