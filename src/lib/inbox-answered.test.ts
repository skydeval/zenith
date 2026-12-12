import {describe, expect, it} from 'vitest'

import {answeredSince} from './inbox-answered'

const r = (createdAt: string, updatedAt?: string) => ({createdAt, updatedAt})

describe('Umbrae reports answered since last seen', () => {
  it('counts a report a moderator changed after the reports were last seen', () => {
    const reports = [r('2026-12-01T10:00:00Z', '2026-12-03T10:00:00Z'), r('2026-12-01T10:00:00Z', '2026-12-01T12:00:00Z')]
    expect(answeredSince(reports, '2026-12-02T00:00:00Z')).toBe(1)
  })
  it('counts nothing once the reports were seen after every change', () => {
    const reports = [r('2026-12-01T10:00:00Z', '2026-12-03T10:00:00Z'), r('2026-12-01T10:00:00Z', '2026-12-01T12:00:00Z')]
    expect(answeredSince(reports, '2026-12-04T00:00:00Z')).toBe(0)
  })
  it('never counts a report nobody has touched since it was sent', () => {
    expect(answeredSince([r('2026-12-03T10:00:00Z', '2026-12-03T10:00:00Z'), r('2026-12-03T10:00:00Z')], undefined)).toBe(0)
  })
  it('counts every answered report when they were never seen', () => {
    expect(answeredSince([r('2026-12-01T10:00:00Z', '2026-12-01T12:00:00Z'), r('2026-12-02T10:00:00Z', '2026-12-02T11:00:00Z')], undefined)).toBe(2)
  })
})
