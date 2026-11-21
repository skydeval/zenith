import {describe, expect, it} from 'vitest'

import {ageFrom, bskyModerationLockFor, bskyModerationOn} from './bsky-moderation'

const prefs = (p: {birthDate?: Date; isOverAge18?: boolean}) =>
  ({birthDate: p.birthDate, declaredAge: p.isOverAge18 === undefined ? undefined : {isOverAge18: p.isOverAge18}}) as never

const yearsAgo = (n: number, dayShift = 0) => {
  const d = new Date()
  d.setFullYear(d.getFullYear() - n)
  d.setDate(d.getDate() + dayShift)
  return d
}

describe('Use Bluesky’s moderation', () => {
  it('counts age, turning a year older on the birthday', () => {
    expect(ageFrom(yearsAgo(18))).toBe(18)
    expect(ageFrom(yearsAgo(18, 1))).toBe(17)
  })

  it('lets only adults turn it off', () => {
    expect(bskyModerationLockFor(prefs({birthDate: yearsAgo(30)}))).toBeNull()
    expect(bskyModerationLockFor(prefs({birthDate: yearsAgo(16)}))).toBe('underAge')
    expect(bskyModerationLockFor(prefs({isOverAge18: true}))).toBeNull()
    expect(bskyModerationLockFor(prefs({}))).toBe('noAge')
    expect(bskyModerationLockFor(undefined)).toBe('noAge')
  })

  it('stays on for a minor, or before preferences load, even if turned off', () => {
    expect(bskyModerationOn(prefs({birthDate: yearsAgo(30)}), true)).toBe(false)
    expect(bskyModerationOn(prefs({birthDate: yearsAgo(16)}), true)).toBe(true)
    expect(bskyModerationOn(undefined, true)).toBe(true)
    expect(bskyModerationOn(prefs({birthDate: yearsAgo(30)}), false)).toBe(true)
  })
})
