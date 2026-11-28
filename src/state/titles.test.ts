import {describe, expect, it} from 'vitest'

import {tabTitle} from './titles'

describe('tab title', () => {
  it('reads as a tab title', () => {
    expect(tabTitle('Post by @alice.test', 0)).toBe('Post by @alice.test — Zenith')
    expect(tabTitle('Discover', 3)).toBe('(3) Discover — Zenith')
    expect(tabTitle('Notifications', 1200)).toBe('(999+) Notifications — Zenith')
    expect(tabTitle(undefined, 0)).toBe('Zenith')
  })
})
