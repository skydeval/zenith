import {describe, expect, it} from 'vitest'

import type {Facet} from '../types'
import {textWithFullLinks} from './richtext'

const bytes = (s: string) => new TextEncoder().encode(s).length

describe('copying post text', () => {
  it('puts the full address back in place of a shortened link', () => {
    const shown = 'see example.com/a/very/long/pa... now'
    const start = bytes('see ')
    const facets = [{index: {byteStart: start, byteEnd: start + bytes('example.com/a/very/long/pa...')}, features: [{$type: 'app.bsky.richtext.facet#link', uri: 'https://example.com/a/very/long/path?q=1'}]}] as unknown as Facet[]
    expect(textWithFullLinks(shown, facets)).toBe('see https://example.com/a/very/long/path?q=1 now')
  })
  it('leaves mentions and text without links as written', () => {
    const facets = [{index: {byteStart: 0, byteEnd: 6}, features: [{$type: 'app.bsky.richtext.facet#mention', did: 'did:plc:a'}]}] as unknown as Facet[]
    expect(textWithFullLinks('@a.bsky hi', facets)).toBe('@a.bsky hi')
    expect(textWithFullLinks('plain', undefined)).toBe('plain')
  })
})
