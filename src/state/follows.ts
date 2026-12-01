import {type Client} from '@atproto/lex'
import {type AtUriString, type DidString} from '@atproto/syntax'
import {deleteFollow, follow} from '@bsky/sdk'
import {createRoot} from 'solid-js'
import {createStore, produce} from 'solid-js/store'

import type {ProfileDetailed} from '../types'
import {noteFollowing} from '#/horizon/umbrae/lists'

import {reportWriteError} from './interactions'
import {needAccount} from './guest'

/*
 * Follow and unfollow, shown at once, with the same write queue as likes:
 * taps during a write fold into one more write; a failure rolls back.
 */
type Override = {record: string | undefined; want: boolean; delta: number; busy: boolean}

const state = createRoot(() => {
  const [overrides, setOverrides] = createStore<Record<string, Override>>({})
  return {overrides, setOverrides}
})

export function isFollowing(p: ProfileDetailed) {
  const o = state.overrides[p.did]
  return o ? o.want : !!p.viewer?.following
}

export function followerCount(p: ProfileDetailed) {
  return Math.max(0, (p.followersCount ?? 0) + (state.overrides[p.did]?.delta ?? 0))
}

function set(did: string, fn: (o: Override) => void) {
  state.setOverrides(produce((all) => fn(all[did]!)))
}

async function sync(client: Client, did: string) {
  for (;;) {
    const o = state.overrides[did]
    if (!o || o.busy) return
    const wanted = o.want
    const record = o.record
    if (wanted === !!record) return
    set(did, (x) => {
      x.busy = true
    })
    try {
      if (wanted) {
        const res = await client.call(follow, {did: did as DidString})
        set(did, (x) => {
          x.record = res.uri
          x.busy = false
        })
      } else {
        await client.call(deleteFollow, record as AtUriString)
        set(did, (x) => {
          x.record = undefined
          x.busy = false
        })
      }
    } catch (e) {
      set(did, (x) => {
        x.busy = false
        const had = !!x.record
        if (x.want !== had) x.delta += had ? 1 : -1
        x.want = had
      })
      /* The write failed: lists apply as the follow really stands. */
      noteFollowing(did, !!state.overrides[did]?.record)
      reportWriteError(wanted ? 'follow' : 'unfollow', e)
      return
    }
  }
}

export function toggleFollow(client: Client, p: ProfileDetailed) {
  if (!needAccount()) return
  if (!state.overrides[p.did]) {
    state.setOverrides(
      produce((all) => {
        all[p.did] = {record: p.viewer?.following, want: !!p.viewer?.following, delta: 0, busy: false}
      }),
    )
  }
  set(p.did, (x) => {
    x.want = !x.want
    x.delta += x.want ? 1 : -1
  })
  /* Following someone lifts a list's block or mute of them at once; unfollowing puts it back. */
  noteFollowing(p.did, !!state.overrides[p.did]?.want)
  void sync(client, p.did)
}

/** Accounts followed by a write made elsewhere (Follow all): shown as followed, with the record to unfollow. */
export function markFollowed(did: string, record: string) {
  noteFollowing(did, true)
  state.setOverrides(
    produce((all) => {
      const o = all[did]
      if (o) {
        if (!o.want) o.delta += 1
        o.want = true
        o.record = record
      } else {
        all[did] = {record, want: true, delta: 1, busy: false}
      }
    }),
  )
}
