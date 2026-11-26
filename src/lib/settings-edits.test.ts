import {describe, expect, it} from 'vitest'

import type {SavedFeed} from '../types'
import {allowFrom, editSaved, moveSavedTo, stepSaved, formatCode, knownFollowersLine, withSelfLabel, expiryFor, normalizeSort, replyChoice, toggleReplyGroup, keepListsWhere} from './settings-edits'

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
  it("maps older values onto the three on offer", () => {
    expect(normalizeSort('oldest')).toBe('oldest')
    expect(normalizeSort('newest')).toBe('newest')
    expect(normalizeSort('most-likes')).toBe('top')
    expect(normalizeSort(undefined)).toBe('top')
  })
})

describe('muted word durations', () => {
  it("ends after the chosen length, or never", () => {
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

describe('Umbrae reply lists', () => {
  const hidden = (u: string) => u.includes('/tools.umbrae.list/')
  it('keeps groups and Umbrae lists, leaves other lists out', () => {
    const c = {mode: 'some' as const, some: ['following', 'list:at://me/app.bsky.graph.list/1', 'list:at://me/tools.umbrae.list/2']}
    expect(keepListsWhere(c, hidden)).toEqual({mode: 'some', some: ['following', 'list:at://me/tools.umbrae.list/2']})
  })
  it('never opens replies by leaving a list out', () => {
    expect(keepListsWhere({mode: 'some', some: ['list:at://me/app.bsky.graph.list/1']}, hidden)).toEqual({mode: 'nobody', some: []})
    expect(keepListsWhere({mode: 'everybody', some: []}, hidden)).toEqual({mode: 'everybody', some: []})
  })
})

describe('email codes', () => {
  it("formats codes for sending", () => {
    expect(formatCode(' abcde fghij ')).toBe('ABCDE-FGHIJ')
    expect(formatCode('abcde-fghij')).toBe('ABCDE-FGHIJ')
    expect(formatCode('12345')).toBe('12345')
    expect(formatCode('ab_cd')).toBe('ab_cd')
  })
})

describe('profile self-labels', () => {
  it('adds and removes one label, keeping the record and other labels', () => {
    const on = withSelfLabel({displayName: 'Me', labels: {$type: 'com.atproto.label.defs#selfLabels', values: [{val: 'porn'}]}}, 'bot', true)
    expect(on).toEqual({displayName: 'Me', labels: {$type: 'com.atproto.label.defs#selfLabels', values: [{val: 'porn'}, {val: 'bot'}]}})
    const off = withSelfLabel(on, 'porn', false)
    expect((off.labels as {values: unknown[]}).values).toEqual([{val: 'bot'}])
    expect(withSelfLabel(off, 'bot', false)).toEqual({displayName: 'Me'})
    expect(withSelfLabel(undefined, '!no-unauthenticated', true)).toEqual({labels: {$type: 'com.atproto.label.defs#selfLabels', values: [{val: '!no-unauthenticated'}]}})
  })
})

describe('followed by', () => {
  const f = (n: string) => ({handle: `${n}.test`, displayName: n})
  const v = (count: number, followers: ReturnType<typeof f>[]) => ({viewer: {knownFollowers: {count, followers}}})
  it("reads as the Followed by line", () => {
    expect(knownFollowersLine({})).toBeUndefined()
    expect(knownFollowersLine(v(1, [f('Ann')]))).toBe('Followed by Ann')
    expect(knownFollowersLine(v(2, [f('Ann'), f('Bo')]))).toBe('Followed by Ann and Bo')
    expect(knownFollowersLine(v(3, [f('Ann'), f('Bo')]))).toBe('Followed by Ann, Bo, and 1 other')
    expect(knownFollowersLine(v(9, [f('Ann'), f('Bo')]))).toBe('Followed by Ann, Bo, and 7 others')
  })
})

describe('reordering saved feeds by dragging', () => {
  const sf = (id: string, pinned: boolean) => ({id, type: 'feed', value: `at://x/${id}`, pinned}) as SavedFeed
  const list = [sf('a', true), sf('b', true), sf('c', true), sf('x', false), sf('y', false)]
  const ids = (l: SavedFeed[]) => l.map((s) => s.id).join('')

  it('puts a feed before or after the one it lands on', () => {
    expect(ids(moveSavedTo(list, 'c', 'a', false))).toBe('cabxy')
    expect(ids(moveSavedTo(list, 'a', 'c', true))).toBe('bcaxy')
    expect(ids(moveSavedTo(list, 'y', 'x', false))).toBe('abcyx')
  })

  it('never crosses between pinned and the rest, and leaves a no-op alone', () => {
    expect(moveSavedTo(list, 'x', 'a', false)).toBe(list)
    expect(moveSavedTo(list, 'a', 'b', false)).toBe(list)
    expect(moveSavedTo(list, 'a', 'a', true)).toBe(list)
  })

  it('steps one place within its group from the keyboard', () => {
    expect(ids(stepSaved(list, 'b', -1))).toBe('bacxy')
    expect(ids(stepSaved(list, 'c', 1))).toBe('abcxy')
    expect(stepSaved(list, 'c', 1)).toBe(list)
    expect(ids(stepSaved(list, 'x', 1))).toBe('abcyx')
    expect(stepSaved(list, 'x', -1)).toBe(list)
  })
})
