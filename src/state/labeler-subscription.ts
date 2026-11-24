import {Client as LexClient} from '@atproto/lex'
import {addLabeler, removeLabeler} from '@bsky/sdk'

import {listLocalKeys, readLocal} from '#/horizon/session/local-store'
import {isNonConfigurableModerationAuthority} from '#/state/session/additional-moderation-authorities'

import {accountPrefs, changeAccountPrefs} from './account-prefs'
import {showMessage} from './interactions'

/*
 * Subscribing to a labeler, as the shared labeler header does: a labeler's
 * profile offers Subscribe / Unsubscribe in place of Follow. Moderation
 * picks the change up from the preferences (its labels, its headers).
 */

/** the shared MAX_LABELERS. */
export const MAX_LABELERS = 20

/** Bluesky's own moderation service: always on, never a subscription. */
export const BSKY_MODERATION = 'did:plc:ar7c4by46qjdydhdevvrndac'

/*
 * Kryphocron labelers, as the shared code keeps them (horizon:kryphocronLabelers:*
 * on this device): never subscribed to, since a subscription would put one
 * in the labeler header. Read directly; the shared module needs React.
 */
function isKryphocronLabeler(did: string): boolean {
  for (const key of listLocalKeys('horizon:kryphocronLabelers:')) {
    try {
      const list: unknown = JSON.parse(readLocal(key) ?? '[]')
      if (Array.isArray(list) && list.includes(did)) return true
    } catch {
      /* A broken entry names no one. */
    }
  }
  return false
}

/**
 * Whether a labeler can be subscribed to at all: not one of the app's own
 * (always on, like Bluesky's moderation), not a global authority, not a
 * kryphocron labeler.
 */
export function canSubscribe(did: string): boolean {
  return did !== BSKY_MODERATION && !(LexClient.appLabelers as readonly string[]).includes(did) && !isNonConfigurableModerationAuthority(did) && !isKryphocronLabeler(did)
}

export function isSubscribed(did: string): boolean {
  return !!accountPrefs()?.moderationPrefs?.labelers?.some((l) => l.did === did)
}

export function toggleSubscribe(did: string): void {
  const on = !isSubscribed(did)
  const count = accountPrefs()?.moderationPrefs?.labelers?.length ?? 0
  if (on && count >= MAX_LABELERS) {
    showMessage('You can only subscribe to twenty labelers, and you’ve reached your limit of twenty.')
    return
  }
  void changeAccountPrefs(
    (p) => ({
      ...p,
      moderationPrefs: {
        ...p.moderationPrefs,
        labelers: on ? [...p.moderationPrefs.labelers, {did: did as `did:${string}:${string}`, labels: {}}] : p.moderationPrefs.labelers.filter((l) => l.did !== did),
      },
    }),
    (pds) => pds.call(on ? addLabeler : removeLabeler, did as never),
  ).catch(() => showMessage(on ? 'Couldn’t subscribe to this labeler.' : 'Couldn’t unsubscribe from this labeler.'))
}
