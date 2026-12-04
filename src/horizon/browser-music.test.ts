import {beforeEach, describe, expect, it} from 'vitest'

import {BROWSER_LISTS_TTL_MS, browserListsTransport} from './browser-music'

const DAY = 24 * 60 * 60_000
const list = (name: string, at: string) => ({value: {name, songs: []}, updatedAt: at})

describe('lists kept by this browser', () => {
  beforeEach(() => localStorage.clear())

  it('keeps lists per account, and for signed-out visitors apart', async () => {
    await browserListsTransport('did:plc:a').put({l1: list('Mine', '2026-12-01T00:00:00Z')})
    await browserListsTransport('').put({l2: list('Guest', '2026-12-01T00:00:00Z')})
    expect(Object.keys(await browserListsTransport('did:plc:a').get())).toEqual(['l1'])
    expect(Object.keys(await browserListsTransport('').get())).toEqual(['l2'])
  })

  it('keeps the later change of a list', async () => {
    const t = browserListsTransport('did:plc:a')
    await t.put({l1: list('New', '2026-12-02T00:00:00Z')})
    await t.put({l1: list('Old', '2026-12-01T00:00:00Z')})
    expect((await t.get()).l1?.value?.name).toBe('New')
  })

  it('drops a copy nobody came back to within 30 days', async () => {
    let now = Date.parse('2026-12-01T00:00:00Z')
    const t = browserListsTransport('did:plc:a', () => now)
    await t.put({l1: list('Mine', '2026-12-01T00:00:00Z')})
    now += BROWSER_LISTS_TTL_MS + DAY
    expect(await t.get()).toEqual({})
  })

  it('a visit starts the 30 days again', async () => {
    let now = Date.parse('2026-12-01T00:00:00Z')
    const t = browserListsTransport('did:plc:a', () => now)
    await t.put({l1: list('Mine', '2026-12-01T00:00:00Z')})
    now += 20 * DAY
    expect(Object.keys(await t.get())).toEqual(['l1'])
    now += 20 * DAY
    expect(Object.keys(await t.get())).toEqual(['l1'])
  })

  it('clears once the lists live in a space', async () => {
    const t = browserListsTransport('did:plc:a')
    await t.put({l1: list('Mine', '2026-12-01T00:00:00Z')})
    t.clear()
    expect(await t.get()).toEqual({})
  })
})
