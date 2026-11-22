import {describe, expect, it} from 'vitest'

import {formatTime} from './MediaControls'

describe('video times', () => {
  it('reads as players show them', () => {
    expect(formatTime(0)).toBe('0:00')
    expect(formatTime(65.9)).toBe('1:05')
    expect(formatTime(3725)).toBe('1:02:05')
    expect(formatTime(Number.NaN)).toBe('0:00')
  })
})
