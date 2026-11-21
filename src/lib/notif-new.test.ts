import {describe, expect, it} from 'vitest'

import {countNew, mergeFresh, newestTime} from './notif-new'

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

  it('puts a fresh page on top, keeping older pages and dropping rows it replaced', () => {
    const n = (id: string, h: number) => ({id, indexedAt: `2026-11-21T${String(h).padStart(2, '0')}:00:00Z`})
    const shown = [n('g1', 10), n('b', 9), n('c', 8), n('d', 7)]
    /* g1 grew into g2 (new id, newer); b is still on the first page. */
    const r = mergeFresh([n('g2', 11), n('b', 9), n('c', 8)], shown)
    expect(r.replaced).toBe(false)
    expect(r.list.map((x) => x.id)).toEqual(['g2', 'b', 'c', 'd'])
    /* A fresh page that doesn't reach the shown ones: there may be a gap, so it replaces them. */
    const g = mergeFresh([n('x', 13), n('y', 12)], shown)
    expect(g.replaced).toBe(true)
    expect(g.list.map((x) => x.id)).toEqual(['x', 'y'])
  })
})
