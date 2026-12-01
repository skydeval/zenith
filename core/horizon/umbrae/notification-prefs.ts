/*
 * The account's own Umbrae notification choices: one record at `self` in its
 * only-me group, kept by the account and read by the app that serves its
 * notifications. No record means off.
 */

import {type Client} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'

import {ensureOnlyMe} from './groups'
import {getSpaceRecord, putSpaceRecord} from './protocol'
import {NOTIFICATION_PREFS, SELF_RKEY} from './rules/lexicons'

/**
 * Which new Umbrae posts notify the account: none, top-level posts in groups
 * it's in, or those and posts in its communities.
 */
export type UmbraeNewPosts = 'off' | 'groups' | 'all'

export type UmbraeNotificationPrefs = {newPosts: UmbraeNewPosts}

const NEW_POSTS: readonly UmbraeNewPosts[] = ['off', 'groups', 'all']

/** A record's choices; anything missing or unknown reads as off. */
export function readNotificationPrefs(value: unknown): UmbraeNotificationPrefs {
  const newPosts = (value as {newPosts?: unknown} | undefined)?.newPosts
  return {
    newPosts: NEW_POSTS.includes(newPosts as UmbraeNewPosts)
      ? (newPosts as UmbraeNewPosts)
      : 'off',
  }
}

/** Not there yet: the PDS says so, and that means off. */
function isNotFound(error: unknown): boolean {
  const e = error as {error?: unknown; status?: unknown} | undefined
  return e?.error === 'RecordNotFound' || e?.status === 404
}

/** Your Umbrae notification choices, from your only-me group. */
export async function getUmbraeNotificationPrefs(
  pds: Client,
): Promise<UmbraeNotificationPrefs> {
  const did = pds.assertDid
  const space = await ensureOnlyMe(pds, did)
  try {
    const answer = await getSpaceRecord(pds, {
      space: space.toString(),
      repo: did,
      collection: NOTIFICATION_PREFS,
      rkey: SELF_RKEY,
    })
    return readNotificationPrefs(answer.value)
  } catch (error) {
    if (isNotFound(error)) return {newPosts: 'off'}
    throw error
  }
}

/** Save your Umbrae notification choices in your only-me group. */
export async function putUmbraeNotificationPrefs(
  pds: Client,
  prefs: UmbraeNotificationPrefs,
): Promise<void> {
  const did = pds.assertDid
  const space = await ensureOnlyMe(pds, did)
  const ref = {
    space: space.toString(),
    repo: did,
    collection: NOTIFICATION_PREFS,
    rkey: SELF_RKEY,
  }
  const now = toDatetimeString(new Date())
  /* The first choice's time stays; each change after it is updatedAt. */
  let createdAt: string = now
  try {
    const was = (await getSpaceRecord(pds, ref)).value?.createdAt
    if (typeof was === 'string') createdAt = was
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
  await putSpaceRecord(pds, {
    ...ref,
    record: {
      $type: NOTIFICATION_PREFS,
      newPosts: prefs.newPosts,
      createdAt,
      updatedAt: now,
    },
  })
}
