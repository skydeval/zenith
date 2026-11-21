import {type ModerationOpts} from '@bsky/sdk/moderation'
import {afterEach, describe, expect, it} from 'vitest'

import {setModerationOptsForTests} from '../horizon/moderation'
import type {PostView} from '../types'
import {moderatePostView} from './moderation'

const ME = 'did:plc:me'

function opts(over: Partial<ModerationOpts['prefs']> = {}): ModerationOpts {
  return {
    userDid: ME as ModerationOpts['userDid'],
    prefs: {
      adultContentEnabled: false,
      labels: {},
      /* The SDK only acts on labels from labelers the viewer subscribes to. */
      labelers: [{did: 'did:plc:labeler' as never, labels: {}}],
      mutedWords: [],
      hiddenPosts: [],
      ...over,
    },
    labelDefs: {},
  }
}

let n = 0
function post(over: Partial<PostView> = {}): PostView {
  n++
  return {
    uri: `at://did:plc:author/app.bsky.feed.post/p${n}`,
    cid: `cid${n}`,
    author: {did: 'did:plc:author', handle: 'author.test', viewer: {}} as PostView['author'],
    record: {text: 'just a post', createdAt: new Date().toISOString(), $type: 'app.bsky.feed.post'} as PostView['record'],
    indexedAt: new Date().toISOString(),
    labels: [],
    ...over,
  }
}

const label = (val: string) => ({src: 'did:plc:labeler', uri: 'at://x', val, cts: new Date().toISOString()})

afterEach(() => setModerationOptsForTests(undefined))

describe('moderation decisions', () => {
  it('leaves a clean post alone', () => {
    setModerationOptsForTests(opts())
    const d = moderatePostView(post(), 'list')
    expect(d).toMatchObject({filter: false, blur: false, blurMedia: false})
  })

  it('filters a !hide post from lists and allows no reveal', () => {
    setModerationOptsForTests(opts())
    const p = post({labels: [label('!hide')]})
    expect(moderatePostView(p, 'list').filter).toBe(true)
    const view = moderatePostView(p, 'view')
    expect(view.blur).toBe(true)
    expect(view.noOverride).toBe(true)
  })

  it('covers a post with a muted word', () => {
    setModerationOptsForTests(
      opts({mutedWords: [{value: 'spoiler', targets: ['content'], actorTarget: 'all'} as never]}),
    )
    const d = moderatePostView(post({record: {text: 'big spoiler here', createdAt: new Date().toISOString(), $type: 'app.bsky.feed.post'} as never}), 'list')
    expect(d.filter || d.blur).toBe(true)
    expect(d.reasons.join(' ')).toMatch(/Muted word/)
  })

  it('covers a muted account in lists', () => {
    setModerationOptsForTests(opts())
    const p = post({author: {did: 'did:plc:author', handle: 'author.test', viewer: {muted: true}} as never})
    const d = moderatePostView(p, 'list')
    expect(d.filter || d.blur).toBe(true)
  })

  it('ignores labels from a labeler the viewer does not subscribe to', () => {
    setModerationOptsForTests(opts({labelers: []}))
    const p = post({labels: [{...label('!hide'), src: 'did:plc:stranger'}]})
    expect(moderatePostView(p, 'list').filter).toBe(false)
  })

  it('hides adult media when adult content is off', () => {
    setModerationOptsForTests(opts({adultContentEnabled: false}))
    const d = moderatePostView(post({labels: [label('porn')]}), 'list')
    expect(d.filter || d.blur || d.blurMedia).toBe(true)
  })
})
