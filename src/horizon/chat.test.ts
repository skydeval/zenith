import {describe, expect, it} from 'vitest'

import {unreadTotal} from './chat'

describe('chat unread badge', () => {
  it('counts unread messages in conversations you have not muted', () => {
    const c = (unreadCount: number, muted = false) => ({id: 'x', rev: '1', members: [], unreadCount, muted}) as never
    expect(unreadTotal([c(2), c(3, true), c(1)])).toBe(3)
    expect(unreadTotal([])).toBe(0)
  })
})
