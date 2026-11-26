import {describe, expect, it} from 'vitest'

import {buildReport, REPORT_CATEGORIES, reasonFor, supportedLabelers, type Labeler, type Rules} from './report'

const BSKY = 'did:plc:bsky'
const rules: Rules = {
  bskyDid: BSKY,
  isKryphocronNsid: (n) => !!n && n.startsWith('tools.kryphocron.'),
  canReceiveKryphocron: ({did, collections, nsid}) => did !== BSKY && !!collections?.includes(nsid),
}
const opt = (reason: string) => REPORT_CATEGORIES.flatMap((c) => c.options).find((o) => o.reason.endsWith(reason))!
const bsky: Labeler = {creator: {did: BSKY}}
const accountsOnly: Labeler = {creator: {did: 'did:plc:a'}, subjectTypes: ['account']}
const spamOnly: Labeler = {creator: {did: 'did:plc:s'}, reasonTypes: ['com.atproto.moderation.defs#reasonSpam']}
const kryph: Labeler = {creator: {did: 'did:plc:k'}, subjectCollections: ['tools.kryphocron.feed.post']}
const post = {type: 'post' as const, uri: 'at://x/app.bsky.feed.post/1', cid: 'c', nsid: 'app.bsky.feed.post'}

describe('report routing', () => {
  it('needs a reason first', () => {
    expect(supportedLabelers(post, [bsky], undefined, rules)).toEqual([])
  })

  it('filters by subject type and by reason, old names included', () => {
    const list = supportedLabelers(post, [bsky, accountsOnly, spamOnly], opt('reasonMisleadingSpam'), rules)
    expect(list.map((l) => l.creator.did)).toEqual([BSKY, 'did:plc:s'])
    expect(reasonFor(spamOnly, opt('reasonMisleadingSpam'))).toBe('com.atproto.moderation.defs#reasonSpam')
    expect(reasonFor(bsky, opt('reasonMisleadingSpam'))).toBe('tools.ozone.report.defs#reasonMisleadingSpam')
  })

  it('sends child-safety reasons only to Bluesky', () => {
    const list = supportedLabelers(post, [bsky, spamOnly, {creator: {did: 'did:plc:any'}}], opt('reasonChildSafetyCSAM'), rules)
    expect(list.map((l) => l.creator.did)).toEqual([BSKY])
  })

  it('sends a kryphocron record only to labelers that can read it, whatever the reason', () => {
    const k = {type: 'post' as const, uri: 'at://x/tools.kryphocron.feed.post/1', cid: 'c', nsid: 'tools.kryphocron.feed.post'}
    expect(supportedLabelers(k, [bsky, kryph], opt('reasonChildSafetyCSAM'), rules).map((l) => l.creator.did)).toEqual(['did:plc:k'])
  })

  it('sends an Umbrae post only to a member labeler or the primary labeler, whatever the reason', () => {
    const hiddenRules: Rules = {...rules, isHiddenNsid: (n) => n === 'tools.umbrae.post', canReceiveHidden: (did) => did === 'did:plc:primary' || did === 'did:plc:member'}
    const h = {type: 'post' as const, uri: 'at:space/did:plc:o/tools.umbrae.group/g/did:plc:a/tools.umbrae.post/1', cid: 'c', nsid: 'tools.umbrae.post'}
    const all = [bsky, spamOnly, kryph, {creator: {did: 'did:plc:primary'}}, {creator: {did: 'did:plc:member'}}]
    expect(supportedLabelers(h, all, opt('reasonChildSafetyCSAM'), hiddenRules).map((l) => l.creator.did)).toEqual(['did:plc:primary', 'did:plc:member'])
    /* A public post still goes to every service that takes it. */
    expect(supportedLabelers(post, all, opt('reasonMisleadingSpam'), hiddenRules).map((l) => l.creator.did)).toContain(BSKY)
  })

  it('builds account and record subjects', () => {
    expect(buildReport({type: 'account', did: 'did:plc:z'}, bsky, opt('reasonOther'), ' hi ')).toEqual({
      reasonType: 'tools.ozone.report.defs#reasonOther',
      reason: 'hi',
      subject: {$type: 'com.atproto.admin.defs#repoRef', did: 'did:plc:z'},
    })
    expect(buildReport(post, bsky, opt('reasonOther'), '').subject).toEqual({$type: 'com.atproto.repo.strongRef', uri: post.uri, cid: 'c'})
  })
})
