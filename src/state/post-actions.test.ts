import {describe, expect, it} from 'vitest'

import {isThreadMuted, setThreadMute} from './post-actions'

const post = {uri: 'at://did:plc:a/app.bsky.feed.post/1', cid: 'c', author: {did: 'did:plc:a', handle: 'a.test'}, record: {text: '', createdAt: ''}, indexedAt: ''} as never

describe('thread mutes', () => {
  it('shows the mute at once and keeps it when saved', async () => {
    const root = 'at://did:plc:a/app.bsky.feed.post/root1'
    await setThreadMute({call: async () => ({})} as never, post, root, true)
    expect(isThreadMuted(post, root)).toBe(true)
  })

  it('puts it back when the write fails', async () => {
    const root = 'at://did:plc:a/app.bsky.feed.post/root2'
    const failing = {
      call: async () => {
        throw new Error('down')
      },
    } as never
    await expect(setThreadMute(failing, post, root, true)).rejects.toThrow('down')
    expect(isThreadMuted(post, root)).toBe(false)
  })
})
