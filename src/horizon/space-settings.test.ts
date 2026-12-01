import {describe, expect, it} from 'vitest'

import {bothTransports, readSpaceSettings, spaceSettingsRecord} from './space-settings'
import {settingsHome} from './settings-sync'
import type {SyncedMap, SyncTransport} from '../state/synced'

const at = (s: number) => new Date(Date.UTC(2026, 11, 1, 0, 0, s)).toISOString()

describe('settings kept in the account’s own space', () => {
  it('round-trip, fractions included, as JSON text', () => {
    const map: SyncedMap = {'music.headerAt': {value: 0.35, updatedAt: at(1)}, 'settings.grain': {value: true, updatedAt: at(2)}}
    const record = spaceSettingsRecord(map)
    expect((record.entries as Array<{value: unknown}>).every((e) => typeof e.value === 'string')).toBe(true)
    expect(readSpaceSettings(record)).toEqual(map)
  })

  it('leave out what can’t be read, and keep the newest of a repeated key', () => {
    const got = readSpaceSettings({
      entries: [
        {key: 'a', value: 'not json', updatedAt: at(1)},
        {key: 'b', value: '1', updatedAt: 'whenever'},
        {key: 'c', value: '"old"', updatedAt: at(1)},
        {key: 'c', value: '"new"', updatedAt: at(5)},
        {key: 'd', value: 'null', updatedAt: at(1)},
      ],
    })
    expect(got).toEqual({c: {value: 'new', updatedAt: at(5)}})
  })
})

describe('where settings are kept', () => {
  it('follows what the account has', () => {
    expect(settingsHome({space: true, prism: true})).toBe('both')
    expect(settingsHome({space: true, prism: false})).toBe('space')
    expect(settingsHome({space: false, prism: true})).toBe('prism')
    expect(settingsHome({space: false, prism: false})).toBe('device')
  })
})

describe('both places at once', () => {
  const fake = (map: SyncedMap | Error): SyncTransport & {puts: SyncedMap[]} => {
    const puts: SyncedMap[] = []
    return {
      puts,
      get: async () => {
        if (map instanceof Error) throw map
        return map
      },
      put: async (_did, entries) => {
        if (map instanceof Error) throw map
        puts.push(entries)
      },
    }
  }

  it('reads the newer of each setting', async () => {
    const space = fake({x: {value: 1, updatedAt: at(5)}, y: {value: 'a', updatedAt: at(1)}})
    const prism = fake({x: {value: 2, updatedAt: at(2)}, y: {value: 'b', updatedAt: at(9)}, z: {value: true, updatedAt: at(3)}})
    expect(await bothTransports(space, prism).get('did:plc:me')).toEqual({
      x: {value: 1, updatedAt: at(5)},
      y: {value: 'b', updatedAt: at(9)},
      z: {value: true, updatedAt: at(3)},
    })
  })

  it('keeps going when one place is down, and writes to both', async () => {
    const space = fake({x: {value: 1, updatedAt: at(5)}})
    const prism = fake(new Error('down'))
    expect(await bothTransports(space, prism).get('did:plc:me')).toEqual({x: {value: 1, updatedAt: at(5)}})
    const ok = fake({})
    const also = fake({})
    await bothTransports(ok, also).put('did:plc:me', {x: {value: 1, updatedAt: at(6)}})
    expect(ok.puts).toHaveLength(1)
    expect(also.puts).toHaveLength(1)
  })
})
