import type {BskyPreferences} from '@bsky/sdk'

import {applyBskyModeration} from '#/horizon/bsky-moderation/apply'
import {type BskyModerationLock, bskyModerationLock} from '#/horizon/bsky-moderation/lock'

import {settings} from '../state/settings'

/*
 * "Use Bluesky's moderation" (horizon/bsky-moderation): an
 * adult can turn Bluesky's moderation labeler off; anyone else keeps it.
 * The core lock and apply decide; the choice is kept in this client's
 * settings, per account on this device. Age checks never run on web, so
 * they never lock it here.
 */

/** Age in whole years, as getAge (lib/strings/time) counts it. */
export function ageFrom(birthDate: Date, today = new Date()): number {
  let age = today.getFullYear() - birthDate.getFullYear()
  const m = today.getMonth() - birthDate.getMonth()
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--
  return age
}

export function bskyModerationLockFor(prefs: BskyPreferences | undefined): BskyModerationLock {
  if (!prefs) return 'noAge'
  return bskyModerationLock({
    age: prefs.birthDate ? ageFrom(new Date(prefs.birthDate)) : undefined,
    declaredAdult: (prefs.declaredAge as {isOverAge18?: boolean} | undefined)?.isOverAge18 === true,
    ageCheckLocks: false,
  })
}

/** Whether Bluesky's labeler should be in use: on unless an unlocked account turned it off. */
export function bskyModerationOn(prefs: BskyPreferences | undefined, off = settings.bskyModerationOff): boolean {
  return !(off && prefs !== undefined && bskyModerationLockFor(prefs) === null)
}

/** Put the labeler on or off every request. True when that changed the requests. */
export function syncBskyModeration(prefs: BskyPreferences | undefined): boolean {
  return applyBskyModeration(bskyModerationOn(prefs))
}
