import {afterEach, describe, expect, it} from 'vitest'

import {isMemberLabelerId, setKnownMemberLabelerIds} from '#/horizon/member-labelers/ids'

const MEMBER = 'did:web:labels.example:labeler:abc123'
const PUBLIC = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'

describe('member labeler ids', () => {
  afterEach(() => setKnownMemberLabelerIds([]))

  it('treats the member shape as a member labeler, before any list arrives', () => {
    expect(isMemberLabelerId(MEMBER)).toBe(true)
    expect(isMemberLabelerId(PUBLIC)).toBe(false)
  })

  it('never treats a labeler marked public as a member one, whatever its shape', () => {
    setKnownMemberLabelerIds([], [MEMBER, PUBLIC])
    expect(isMemberLabelerId(MEMBER)).toBe(false)
    expect(isMemberLabelerId(PUBLIC)).toBe(false)
  })

  it('keeps listed member labelers private', () => {
    setKnownMemberLabelerIds([MEMBER], [PUBLIC])
    expect(isMemberLabelerId(MEMBER)).toBe(true)
  })
})
