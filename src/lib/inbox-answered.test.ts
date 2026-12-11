import {describe, expect, it} from 'vitest'

import {answeredSince} from './inbox-answered'

describe('Umbrae reports answered since last seen', () => {
  it('counts a report closed or reopened since', () => {
    expect(answeredSince({1: 'closed', 2: 'open', 3: 'open'}, {1: 'open', 2: 'closed', 3: 'open'})).toBe(2)
  })
  it('counts a closed report never seen, not an open one', () => {
    expect(answeredSince({1: 'closed', 2: 'open'}, {})).toBe(1)
  })
  it('counts nothing when nothing changed', () => {
    expect(answeredSince({1: 'closed', 2: 'open'}, {1: 'closed', 2: 'open'})).toBe(0)
  })
})
