import {describe, expect, it} from 'vitest'

import {share, shareList, uniqueKeys} from './keep-same'

describe('keeping a re-read list steady', () => {
  it('gives back the old object when nothing changed', () => {
    const prev = {a: 1, b: {c: [1, 2], d: 'x'}}
    expect(share(prev, {a: 1, b: {c: [1, 2], d: 'x'}})).toBe(prev)
  })

  it('makes only the changed parts new', () => {
    const prev = {post: {likeCount: 1, author: {handle: 'a'}}, embed: {images: [{src: 'i'}]}}
    const next = share(prev, {post: {likeCount: 2, author: {handle: 'a'}}, embed: {images: [{src: 'i'}]}})
    expect(next).not.toBe(prev)
    expect(next.post).not.toBe(prev.post)
    expect(next.post.likeCount).toBe(2)
    expect(next.post.author).toBe(prev.post.author)
    expect(next.embed).toBe(prev.embed)
  })

  it('sees an added or dropped field as a change', () => {
    const prev = {a: 1} as Record<string, unknown>
    expect(share(prev, {a: 1, b: undefined})).not.toBe(prev)
    expect(share({a: 1, b: 2}, {a: 1})).toEqual({a: 1})
  })

  it('matches list items by key, wherever they moved', () => {
    const a = {uri: 'a', n: 1}
    const b = {uri: 'b', n: 1}
    const out = shareList([a, b], [{uri: 'new', n: 0}, {uri: 'b', n: 1}, {uri: 'a', n: 2}], (x) => x.uri)
    expect(out[1]).toBe(b)
    expect(out[2]).not.toBe(a)
    expect(out[2]!.n).toBe(2)
  })

  it('numbers repeated keys so every row has its own', () => {
    expect(uniqueKeys(['a', 'b', 'a', 'a'], (x) => x)).toEqual(['a', 'b', 'a#2', 'a#3'])
  })
})
