import {describe, expect, it} from 'vitest'

import {mergeSynced} from './synced'

const at = (m: number) => new Date(Date.UTC(2026, 10, 23, 12, m)).toISOString()

describe('mergeSynced', () => {
  it('takes the newer copy of each setting', () => {
    const local = {a: {value: 1, updatedAt: at(5)}, b: {value: 'here', updatedAt: at(1)}}
    const remote = {a: {value: 2, updatedAt: at(3)}, b: {value: 'there', updatedAt: at(9)}}
    const {apply, push} = mergeSynced(local, remote)
    expect(apply).toEqual({b: remote.b})
    expect(push).toEqual({a: local.a})
  })

  it('sends up what only this device has, and takes what only prism has', () => {
    const {apply, push} = mergeSynced({mine: {value: true, updatedAt: at(1)}}, {theirs: {value: false, updatedAt: at(2)}})
    expect(push).toEqual({mine: {value: true, updatedAt: at(1)}})
    expect(apply).toEqual({theirs: {value: false, updatedAt: at(2)}})
  })

  it('leaves settings changed at the same moment alone', () => {
    const same = {k: {value: 1, updatedAt: at(4)}}
    expect(mergeSynced(same, {k: {value: 1, updatedAt: at(4)}})).toEqual({apply: {}, push: {}})
  })
})
