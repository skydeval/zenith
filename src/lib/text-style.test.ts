import {describe, expect, it} from 'vitest'

import {styleForKey, styleSelection, toggleStyle} from './text-style'

describe('styling post text', () => {
  it('makes and unmakes bold and italic, and both together', () => {
    const bold = toggleStyle('Hi 42!', 'bold')
    expect(bold).toBe('𝗛𝗶 𝟰𝟮!')
    expect(toggleStyle(bold, 'bold')).toBe('Hi 42!')
    const both = toggleStyle(bold, 'italic')
    expect(both).toBe('𝙃𝙞 𝟰𝟮!')
    expect(toggleStyle(both, 'bold')).toBe('𝘏𝘪 42!')
  })

  it('underlines and strikes each character but not spaces', () => {
    expect(toggleStyle('a b', 'underline')).toBe('a̲ b̲')
    expect(toggleStyle('a̲ b̲', 'underline')).toBe('a b')
    expect(toggleStyle('ab', 'strike')).toBe('a̶b̶')
    expect(toggleStyle(toggleStyle('ab', 'bold'), 'strike')).toBe('𝗮̶𝗯̶')
  })

  it('styles only the selected stretch, keeping marks with their letters', () => {
    const r = styleSelection('say hi now', 4, 6, 'bold')
    expect(r.value).toBe('say 𝗵𝗶 now')
    expect(r.value.slice(r.start, r.end)).toBe('𝗵𝗶')
    const u = styleSelection('a̲b', 0, 1, 'strike')
    expect(u.value).toBe('a̶̲b')
  })

  it('knows the shortcuts', () => {
    const k = (key: string, shiftKey = false) => styleForKey({key, ctrlKey: true, metaKey: false, shiftKey, altKey: false})
    expect([k('b'), k('i'), k('u'), k('X', true), k('x')]).toEqual(['bold', 'italic', 'underline', 'strike', undefined])
  })
})
