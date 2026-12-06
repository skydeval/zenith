import {describe, expect, it} from 'vitest'

import {reasonName, subjectOf} from './moderate'

describe('subjectOf', () => {
  it('an account is a repoRef', () => {
    expect(subjectOf({did: 'did:plc:aaaa'})).toEqual({$type: 'com.atproto.admin.defs#repoRef', did: 'did:plc:aaaa'})
  })
  it('a public post is a strongRef', () => {
    expect(subjectOf({uri: 'at://did:plc:aaaa/app.bsky.feed.post/3k', cid: 'bafy'})).toEqual({$type: 'com.atproto.repo.strongRef', uri: 'at://did:plc:aaaa/app.bsky.feed.post/3k', cid: 'bafy'})
  })
})

describe('reasonName', () => {
  it('reads a reason token as words', () => {
    expect(reasonName('tools.ozone.report.defs#reasonMisleadingSpam')).toBe('Misleading spam')
    expect(reasonName('com.atproto.moderation.defs#reasonRude')).toBe('Rude')
  })
})
