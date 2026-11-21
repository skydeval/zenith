import {describe, expect, it} from 'vitest'

import {systemText} from './chat-system'

const names: Record<string, string> = {'did:a': 'Ana', 'did:b': 'Bo'}
const nameOf = (d: string) => names[d] ?? 'Someone'
const P = 'chat.bsky.convo.defs#systemMessageData'

describe('group chat system lines', () => {
  it('names who did what', () => {
    expect(systemText({$type: `${P}AddMember`, member: {did: 'did:b'}, addedBy: {did: 'did:a'}}, nameOf)).toBe('Ana added Bo')
    expect(systemText({$type: `${P}RemoveMember`, member: {did: 'did:b'}, removedBy: {did: 'did:a'}}, nameOf)).toBe('Ana removed Bo')
    expect(systemText({$type: `${P}MemberJoin`, member: {did: 'did:b'}}, nameOf)).toBe('Bo joined')
    expect(systemText({$type: `${P}MemberLeave`, member: {did: 'did:x'}}, nameOf)).toBe('Someone left')
    expect(systemText({$type: `${P}EditGroup`, newName: 'Pals'}, nameOf)).toBe('The group was renamed to “Pals”')
    expect(systemText({$type: 'something#new'}, nameOf)).toBe('The chat changed')
  })
})
