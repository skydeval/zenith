import {describe, expect, it} from 'vitest'

import {mergeLists, readListsAnswer} from './music-sync'

const at = (m: number) => new Date(Date.UTC(2026, 10, 23, 12, m)).toISOString()
const list = (name: string) => ({name, songs: []})

describe('music sync', () => {
  it('takes the newer copy of each list, and sends up what only this device has', () => {
    const local = {a: {value: list('mine, newer'), updatedAt: at(5)}, b: {value: list('mine, older'), updatedAt: at(1)}, c: {value: list('only here'), updatedAt: at(2)}}
    const remote = {a: {value: list('theirs, older'), updatedAt: at(3)}, b: {value: list('theirs, newer'), updatedAt: at(9)}, d: {value: list('only there'), updatedAt: at(4)}}
    const {apply, push} = mergeLists(local, remote)
    expect(Object.keys(apply).sort()).toEqual(['b', 'd'])
    expect(Object.keys(push).sort()).toEqual(['a', 'c'])
  })

  it('reads prism’s answer, leaving out its preferences and anything malformed', () => {
    const got = readListsAnswer({
      lists: {
        l1: {value: {name: 'Road trip', songs: [{id: 's1', url: 'https://youtu.be/jNQXAC9IVRw', kind: 'youtube', ref: 'jNQXAC9IVRw'}, {id: 's2'}]}, updatedAt: at(1)},
        $prefs: {value: {autoplay: false}, updatedAt: at(1)},
        bad: {value: {name: 'x'}, updatedAt: at(1)},
        noTime: {value: {name: 'y', songs: []}},
      },
    })
    expect(Object.keys(got)).toEqual(['l1'])
    expect(got.l1!.value!.songs).toEqual([{id: 's1', url: 'https://youtu.be/jNQXAC9IVRw', kind: 'youtube', ref: 'jNQXAC9IVRw', shared: false}])
  })
})
