import {describe, expect, it} from 'vitest'

import {clockOffset} from './server-clock'

const t = (iso: string) => Date.parse(iso)

describe('the site clock', () => {
  it('finds a computer clock running behind', () => {
    /* Sent and back at 10:00:00.2 to 10:00:00.4 here; the server says 10:00:10. */
    const off = clockOffset('Sat, 28 Nov 2026 10:00:10 GMT', t('2026-11-28T10:00:00.200Z'), t('2026-11-28T10:00:00.400Z'))
    expect(off).toBe(10_200)
  })
  it('finds a computer clock running ahead', () => {
    const off = clockOffset('Sat, 28 Nov 2026 10:00:00 GMT', t('2026-11-28T10:05:00.000Z'), t('2026-11-28T10:05:00.200Z'))
    expect(off).toBe(-299_600)
  })
  it('leaves a difference within the header’s rounding alone', () => {
    expect(clockOffset('Sat, 28 Nov 2026 10:00:00 GMT', t('2026-11-28T10:00:00.900Z'), t('2026-11-28T10:00:01.100Z'))).toBe(0)
  })
  it('can’t tell from a missing header, a bad one, or a slow trip', () => {
    expect(clockOffset(null, 0, 100)).toBeUndefined()
    expect(clockOffset('not a date', 0, 100)).toBeUndefined()
    expect(clockOffset('Sat, 28 Nov 2026 10:00:00 GMT', 0, 6_000)).toBeUndefined()
  })
})
