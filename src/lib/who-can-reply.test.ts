import {describe, expect, it} from 'vitest'

import {whoCanReplyText} from './who-can-reply'

describe('who can reply', () => {
  it("reads as the shared sentence", () => {
    expect(whoCanReplyText([{type: 'everybody'}], 'a.test')).toBe('Everybody can reply to this post.')
    expect(whoCanReplyText([{type: 'nobody'}], 'a.test')).toBe('Replies to this post are disabled.')
    expect(whoCanReplyText([{type: 'mention'}], 'a.test')).toBe('Only mentioned users can reply.')
    expect(whoCanReplyText([{type: 'mention'}, {type: 'followers'}], 'a.test')).toBe('Only mentioned users and users following @a.test can reply.')
    expect(
      whoCanReplyText([{type: 'following'}, {type: 'mention'}, {type: 'list', list: 'at://l'}], 'a.test', [{uri: 'at://l', name: 'Pals'}]),
    ).toBe('Only users followed by @a.test, mentioned users, and Pals members can reply.')
  })
})
