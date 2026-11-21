/*
 * Query keys from the shared stock query modules (post-feed, profile), for the
 * shared kryphocron code that invalidates or reads them. The stock modules
 * themselves are React Query hook files that pull in the whole app. Values
 * must match the shared exactly.
 */
import {withPrivateKey} from '#/horizon/private/feed/keys'

export const RQKEY_ROOT = 'post-feed'

export function RQKEY(feedDesc: string, params?: Record<string, unknown>) {
  return withPrivateKey(feedDesc, [RQKEY_ROOT, feedDesc, params || {}])
}
