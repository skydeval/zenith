import {describe, expect, it} from 'vitest'

import {accountPrefs, setAccountPrefsForTests} from './account-prefs'
import {BSKY_MODERATION, canSubscribe, isSubscribed, MAX_LABELERS, toggleSubscribe} from './labeler-subscription'

type P = Parameters<typeof setAccountPrefsForTests>[0] & object

const withLabelers = (dids: string[]) => ({moderationPrefs: {labelers: dids.map((did) => ({did, labels: {}}))}}) as unknown as P
const pds = {call: async () => undefined} as never

describe('labeler subscriptions', () => {
  it('subscribes and unsubscribes', () => {
    setAccountPrefsForTests(withLabelers([]), pds)
    toggleSubscribe('did:plc:a')
    expect(isSubscribed('did:plc:a')).toBe(true)
    toggleSubscribe('did:plc:a')
    expect(isSubscribed('did:plc:a')).toBe(false)
  })

  it('stops at the limit', () => {
    setAccountPrefsForTests(withLabelers(Array.from({length: MAX_LABELERS}, (_, i) => `did:plc:${i}`)), pds)
    toggleSubscribe('did:plc:new')
    expect(isSubscribed('did:plc:new')).toBe(false)
    expect(accountPrefs()?.moderationPrefs.labelers).toHaveLength(MAX_LABELERS)
  })

  it('never offers Bluesky’s own moderation', () => {
    expect(canSubscribe(BSKY_MODERATION)).toBe(false)
    expect(canSubscribe('did:plc:someone')).toBe(true)
  })
})
