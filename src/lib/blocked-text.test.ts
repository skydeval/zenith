import {describe, expect, it} from 'vitest'

import {blockedItemText} from './blocked-text'

const item = (viewer?: {blocking?: string; blockedBy?: boolean}) => ({$type: 'app.bsky.unspecced.defs#threadItemBlocked', author: {did: 'did:plc:x', viewer}})

describe('blockedItemText', () => {
  it('says which side blocked', () => {
    expect(blockedItemText(item({blocking: 'at://did:plc:me/app.bsky.graph.block/1'}))).toBe('Post from an account you blocked.')
    expect(blockedItemText(item({blockedBy: true}))).toBe('Post from an account that blocked you.')
    expect(blockedItemText(item({blocking: 'at://b', blockedBy: true}))).toMatch(/you blocked, that also blocked you/)
  })
  it('never blames you for a block between other people in the thread', () => {
    expect(blockedItemText(item({}))).toMatch(/between its author and someone in this thread/)
    expect(blockedItemText(item())).toMatch(/between its author/)
    expect(blockedItemText(undefined)).toMatch(/between its author/)
  })
})
