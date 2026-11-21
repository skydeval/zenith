import {describe, expect, it} from 'vitest'

import {resolveTheme} from './theme'

describe('theme', () => {
  it('follows the device on System', () => {
    expect(resolveTheme('system', 'dim', true)).toBe('dim')
    expect(resolveTheme('system', 'dim', false)).toBe('light')
    expect(resolveTheme(undefined, undefined, true)).toBe('dark')
  })

  it('keeps Light and Dark whatever the device says', () => {
    expect(resolveTheme('light', 'dim', true)).toBe('light')
    expect(resolveTheme('dark', 'dim', false)).toBe('dim')
    expect(resolveTheme('dark', undefined, false)).toBe('dark')
  })
})
