import {describe, expect, it} from 'vitest'

import {countNew, newestTime} from './notif-new'

const at = (iso: string) => ({indexedAt: iso})

describe('new notifications', () => {
  it('counts only rows newer than the newest shown', () => {
    const shown = [at('2026-11-21T10:00:00Z'), at('2026-11-21T09:00:00Z')]
    const fresh = [at('2026-11-21T10:05:00Z'), at('2026-11-21T10:01:00Z'), at('2026-11-21T10:00:00Z'), at('2026-11-21T09:00:00Z')]
    expect(countNew(fresh, shown)).toBe(2)
  })
  it('finds nothing new in the same page', () => {
    const shown = [at('2026-11-21T10:00:00Z')]
    expect(countNew(shown, shown)).toBe(0)
  })
  it('treats an empty list as older than anything', () => {
    expect(newestTime([])).toBe(0)
    expect(countNew([at('2026-11-21T10:00:00Z')], [])).toBe(1)
  })
  it('ignores unreadable times', () => {
    expect(newestTime([at('nope'), at('2026-11-21T10:00:00Z')])).toBe(Date.parse('2026-11-21T10:00:00Z'))
  })
})
