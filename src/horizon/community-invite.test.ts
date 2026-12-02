import {describe, expect, it} from 'vitest'

import {readCommunityInvite} from '#/horizon/umbrae/read'

const item = (over: Record<string, unknown> = {}) => ({
  reason: 'communityInvite',
  author: {did: 'did:plc:inviter', handle: 'mod.test'},
  indexedAt: '2026-12-02T10:00:00.000Z',
  isRead: false,
  community: {app: 'did:web:prism.test#umbrae_app', key: 'open-test', name: 'open-test'},
  invitation: {role: 'writer', state: 'pending', updatedAt: '2026-12-02T10:00:00.000Z'},
  ...over,
})

describe('readCommunityInvite', () => {
  it('reads an invitation', () => {
    expect(readCommunityInvite(item())).toEqual({
      author: {did: 'did:plc:inviter', handle: 'mod.test'},
      indexedAt: '2026-12-02T10:00:00.000Z',
      isRead: false,
      community: {app: 'did:web:prism.test#umbrae_app', key: 'open-test', name: 'open-test'},
      invitation: {role: 'writer', state: 'pending', updatedAt: '2026-12-02T10:00:00.000Z'},
    })
  })

  it('ignores other reasons and malformed items', () => {
    expect(readCommunityInvite(item({reason: 'reply'}))).toBeUndefined()
    expect(readCommunityInvite(item({community: {app: 'x'}}))).toBeUndefined()
    expect(readCommunityInvite(null)).toBeUndefined()
  })

  it('keeps an invitation whose moderator chose not to be named', () => {
    const unnamed = readCommunityInvite(item({author: undefined}))
    expect(unnamed?.author).toBeUndefined()
    expect(unnamed?.community.key).toBe('open-test')
    expect(readCommunityInvite(item({author: {}}))?.author).toBeUndefined()
  })

  it('never offers Join on a state prism did not say is pending', () => {
    expect(readCommunityInvite(item({invitation: {state: 'something-new'}}))?.invitation.state).toBe('withdrawn')
    expect(readCommunityInvite(item({invitation: undefined}))?.invitation.state).toBe('withdrawn')
    expect(readCommunityInvite(item({invitation: {state: 'joined'}}))?.invitation.state).toBe('joined')
  })
})
