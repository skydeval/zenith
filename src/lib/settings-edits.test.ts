import {describe, expect, it} from 'vitest'

import type {SavedFeed} from '../types'
import {editSaved, expiryFor, normalizeSort} from './settings-edits'

const f = (id: string, pinned: boolean): SavedFeed => ({id, type: 'feed', value: `at://x/app.bsky.feed.generator/${id}`, pinned}) as SavedFeed
const ids = (l: SavedFeed[]) => l.map((s) => `${s.id}${s.pinned ? '*' : ''}`).join(' ')

describe('saved feeds editing', () => {
  const list = [f('a', true), f('b', true), f('c', false), f('d', false)]

  it('moves pinned feeds up and down among the pinned', () => {
    expect(ids(editSaved(list, 'b', 'up'))).toBe('b* a* c d')
    expect(ids(editSaved(list, 'a', 'down'))).toBe('b* a* c d')
    expect(editSaved(list, 'a', 'up')).toBe(list)
    expect(editSaved(list, 'b', 'down')).toBe(list)
  })

  it('pins to the end of the pinned and unpins to the top of the rest', () => {
    expect(ids(editSaved(list, 'd', 'pin'))).toBe('a* b* d* c')
    expect(ids(editSaved(list, 'a', 'unpin'))).toBe('b* a c d')
  })

  it('removes one feed and leaves the original list alone', () => {
    expect(ids(editSaved(list, 'c', 'remove'))).toBe('a* b* d')
    expect(ids(list)).toBe('a* b* c d')
  })
})

describe('thread sort', () => {
  it("maps older values onto the shared three", () => {
    expect(normalizeSort('oldest')).toBe('oldest')
    expect(normalizeSort('newest')).toBe('newest')
    expect(normalizeSort('most-likes')).toBe('top')
    expect(normalizeSort(undefined)).toBe('top')
  })
})

describe('muted word durations', () => {
  it("ends, or never", () => {
    const now = Date.UTC(2026, 10, 21, 12)
    expect(expiryFor('forever', now)).toBeUndefined()
    expect(new Date(expiryFor('24_hours', now)!).getTime() - now).toBe(24 * 3600_000)
    expect(new Date(expiryFor('30_days', now)!).getTime() - now).toBe(30 * 24 * 3600_000)
  })
})
