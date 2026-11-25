import {describe, expect, it} from 'vitest'

import {prismSettingsTransport, readSettingsAnswer, sendableTimes} from './settings-sync'

describe('readSettingsAnswer', () => {
  it('keeps values with a time and leaves out anything else', () => {
    const at = '2026-11-23T12:00:00.000Z'
    expect(
      readSettingsAnswer({
        settings: {
          labelStyles: {value: {'did:plc:x': {color: '#ff0000', look: 'soft'}}, updatedAt: at},
          'music.place': {value: 'nav', updatedAt: at},
          gone: {value: null, updatedAt: at},
          noTime: {value: 1},
          badTime: {value: 1, updatedAt: 'yesterday'},
        },
      }),
    ).toEqual({
      labelStyles: {value: {'did:plc:x': {color: '#ff0000', look: 'soft'}}, updatedAt: at},
      'music.place': {value: 'nav', updatedAt: at},
    })
    expect(readSettingsAnswer(undefined)).toEqual({})
    expect(readSettingsAnswer({settings: 'no'})).toEqual({})
  })
})

describe('sendableTimes', () => {
  it('sends a time from a clock running ahead as now', () => {
    const now = Date.UTC(2026, 10, 23, 12)
    const ahead = new Date(now + 10 * 60_000).toISOString()
    const fine = new Date(now - 1000).toISOString()
    expect(sendableTimes({a: {value: 1, updatedAt: ahead}, b: {value: 2, updatedAt: fine}}, now)).toEqual({
      a: {value: 1, updatedAt: new Date(now).toISOString()},
      b: {value: 2, updatedAt: fine},
    })
  })
})

describe('prismSettingsTransport', () => {
  it('reads the answer as the client gives it (the body itself, not wrapped)', async () => {
    const at = '2026-11-24T10:12:36.000Z'
    const prism = {call: async () => ({settings: {labelStyles: {value: {'did:plc:x': {color: '#ff0000', look: 'soft'}}, updatedAt: at}}})}
    const got = await prismSettingsTransport(prism as never).get('did:plc:me')
    expect(got.labelStyles?.updatedAt).toBe(at)
  })
})

describe('prismSettingsTransport, fractions', () => {
  it('asks for prism answer read as plain JSON (a setting can be a fraction)', async () => {
    let opts: Record<string, unknown> | undefined
    const prism = {
      call: async (_ns: unknown, _arg: unknown, o: Record<string, unknown>) => {
        opts = o
        return {settings: {'music.headerAt': {value: 0.73, updatedAt: '2026-11-24T20:02:54.000Z'}}}
      },
    }
    const got = await prismSettingsTransport(prism as never).get('did:plc:me')
    expect(opts).toMatchObject({strictResponseProcessing: false, validateResponse: false})
    expect(got['music.headerAt']?.value).toBe(0.73)
  })
})
