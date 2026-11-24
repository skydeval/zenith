import {describe, expect, it} from 'vitest'

import {placeStripes} from './stripes'

describe('placeStripes', () => {
  it('fills the shortest column next', () => {
    const {spots, end} = placeStripes([1, 2, 0.5, 0.5], 100, 3, 0)
    expect(spots.map((s) => s.col)).toEqual([0, 1, 2, 2])
    expect(spots[3]).toEqual({col: 2, row: 51, span: 50})
    expect(end).toBe(201)
  })
  it('treats a missing shape as square', () => {
    expect(placeStripes([NaN, 0], 100, 2, 4).spots.map((s) => s.span)).toEqual([104, 104])
  })
})
