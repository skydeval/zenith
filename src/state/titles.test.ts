import {describe, expect, it} from 'vitest'

import {tabTitle} from './titles'

describe('tab title', () => {
  it('reads as the shared code writes it', () => {
    expect(tabTitle('Post by @alice.test', 0)).toBe('Post by @alice.test — Horizon')
    expect(tabTitle('Discover', 3)).toBe('(3) Discover — Horizon')
    expect(tabTitle('Notifications', 1200)).toBe('(999+) Notifications — Horizon')
    expect(tabTitle(undefined, 0)).toBe('Horizon')
  })
})
