import {describe, expect, it} from 'vitest'

import {bothListsTransports, listRecord, type Lists, type ListsTransport, readListRecord} from './space-music'

const at = (s: number) => new Date(Date.UTC(2026, 11, 1, 0, 0, s)).toISOString()
const song = {id: 'song-1', url: 'https://example.com/a.mp3', kind: 'audio', ref: 'https://example.com/a.mp3', shared: false} as never

describe('a list kept in the account’s own space', () => {
  it('round-trips as JSON text', () => {
    const entry = {value: {name: 'Mix', songs: [song]}, updatedAt: at(1)}
    const record = listRecord(entry)
    expect(typeof record.list).toBe('string')
    expect(readListRecord(record)).toEqual(entry)
  })

  it('keeps a removal, with its time, so it isn’t brought back', () => {
    expect(readListRecord(listRecord({value: null, updatedAt: at(2)}))).toEqual({value: null, updatedAt: at(2)})
  })

  it('leaves out what can’t be read', () => {
    expect(readListRecord({list: 'not json', updatedAt: at(1)})).toBeUndefined()
    expect(readListRecord({list: '{"name":"x","songs":[]}'})).toBeUndefined()
  })
})

describe('the space and prism at once', () => {
  const fake = (lists: Lists | Error): ListsTransport & {puts: Lists[]} => {
    const puts: Lists[] = []
    return {
      puts,
      get: async () => {
        if (lists instanceof Error) throw lists
        return lists
      },
      put: async (l) => {
        puts.push(l)
      },
    }
  }
  const tick = () => new Promise((r) => setTimeout(r, 0))

  it('moves lists only prism kept into the space, and nothing is lost', async () => {
    const space = fake({})
    const prism = fake({a: {value: {name: 'A', songs: [song]}, updatedAt: at(1)}, b: {value: {name: 'B', songs: []}, updatedAt: at(2)}})
    const got = await bothListsTransports(space, prism).get()
    await tick()
    expect(Object.keys(got).sort()).toEqual(['a', 'b'])
    expect(Object.keys(space.puts[0] ?? {}).sort()).toEqual(['a', 'b'])
    expect(prism.puts).toHaveLength(0)
  })

  it('takes the newer of each, and hands each side what it had older', async () => {
    const space = fake({a: {value: {name: 'A new', songs: []}, updatedAt: at(9)}, b: {value: null, updatedAt: at(1)}})
    const prism = fake({a: {value: {name: 'A old', songs: []}, updatedAt: at(3)}, b: {value: {name: 'B', songs: []}, updatedAt: at(5)}})
    const got = await bothListsTransports(space, prism).get()
    await tick()
    expect(got.a.value?.name).toBe('A new')
    expect(got.b.value?.name).toBe('B')
    expect(Object.keys(space.puts[0] ?? {})).toEqual(['b'])
    expect(Object.keys(prism.puts[0] ?? {})).toEqual(['a'])
  })

  it('carries on from the space when prism is down', async () => {
    const space = fake({a: {value: {name: 'A', songs: []}, updatedAt: at(1)}})
    const got = await bothListsTransports(space, fake(new Error('down'))).get()
    expect(got.a.value?.name).toBe('A')
  })
})
