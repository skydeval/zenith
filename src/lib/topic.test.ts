import {describe, expect, it} from 'vitest'

import {shortTopic} from './topic'

describe('topic titles', () => {
  it('keeps a short topic whole', () => {
    expect(shortTopic('Solid')).toBe('Solid')
    expect(shortTopic('a'.repeat(24))).toBe('a'.repeat(24))
  })

  it('shortens a long topic in the middle to 24 characters', () => {
    const out = shortTopic('abcdefghijklmnopqrstuvwxyz0123456789')
    expect(out).toHaveLength(24)
    expect(out.startsWith('abcdefghijkl')).toBe(true)
    expect(out.endsWith('56789')).toBe(true)
    expect(out).toContain('…')
  })
})
