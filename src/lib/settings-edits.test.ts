import {describe, expect, it} from 'vitest'

import type {SavedFeed} from '../types'
import {allowFrom, editSaved, formatCode, expiryFor, normalizeSort, replyChoice, toggleReplyGroup} from './settings-edits'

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

describe('who can reply', () => {
  it('reads Anyone, Nobody and groups from the settings', () => {
    expect(replyChoice([])).toEqual({mode: 'everybody', some: []})
    expect(replyChoice([{type: 'nobody'}]).mode).toBe('nobody')
    expect(replyChoice([{type: 'followers'}, {type: 'list', list: 'at://l'}])).toEqual({mode: 'some', some: ['followers', 'list:at://l']})
  })

  it('ticking a group leaves Anyone; unticking the last one goes back to it', () => {
    const one = toggleReplyGroup({mode: 'everybody', some: []}, 'mention', true)
    expect(allowFrom(one)).toEqual([{type: 'mention'}])
    const two = toggleReplyGroup(one, 'list:at://l', true)
    expect(allowFrom(two)).toEqual([{type: 'mention'}, {type: 'list', list: 'at://l'}])
    const back = toggleReplyGroup(toggleReplyGroup(two, 'mention', false), 'list:at://l', false)
    expect(allowFrom(back)).toEqual([{type: 'everybody'}])
  })
})

describe('email codes', () => {
  it("sends codes as the shared flows do", () => {
    expect(formatCode(' abcde fghij ')).toBe('ABCDE-FGHIJ')
    expect(formatCode('abcde-fghij')).toBe('ABCDE-FGHIJ')
    expect(formatCode('12345')).toBe('12345')
    expect(formatCode('ab_cd')).toBe('ab_cd')
  })
})
