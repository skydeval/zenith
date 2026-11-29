/*
 * Reader rules from Umbrae v0.10.6 (ddb077c): what a client decides from
 * records it holds. Ported from `umbrae::access::hidden_blocks`,
 * `umbrae::community::generator_service_ok` and the currency check in
 * `umbrae::profile::can_view_status`. Tests in `__tests__/reader-test.ts`.
 */

import {type FeedGenerator} from './community'
import {type CommunityRef} from './community-key'
import {FOLLOWERS_SKEY, SPACE_TYPE, STATUS_LIVE} from './lexicons'
import {type Status} from './social'
import {
  checkCommunityPolicy,
  isBlocksSpace,
  isCommunitySpace,
  isEveryoneSpace,
  type Policy,
} from './space'
import {isValidTid, type SpaceRecordUri, type SpaceRef} from './uri'
import {validateRecord} from './validate'

/**
 * The accounts `space`'s owner blocks in hidden mode: the subjects of the
 * owner's valid `app.bsky.graph.block` records in its block space. Records
 * of any other space, by anyone but the owner, or that fail validation
 * count for nothing.
 */
export function hiddenBlocks(
  space: SpaceRef,
  records: Iterable<{uri: SpaceRecordUri; value: Record<string, unknown>}>,
): Set<string> {
  const out = new Set<string>()
  if (!isBlocksSpace(space)) return out
  for (const {uri, value} of records) {
    if (!uri.space.equals(space) || uri.author !== space.authority) continue
    try {
      const read = validateRecord(uri, value)
      if (read?.kind === 'block') out.add(read.block.subject)
    } catch {
      // Not a valid block: it counts for nothing.
    }
  }
  return out
}

/**
 * Whether a hidden feed generator's `service` may answer for it, given the
 * space it lives in and what the reader knows of that space:
 * - a community space: the community's own app, with its policy checked;
 * - an everyone space: the published policy's `managingApp`;
 * - a group or followers space: any service ref.
 * Anything else is unavailable, and clients don't call it.
 */
export function generatorServiceOk(
  generator: FeedGenerator,
  space: SpaceRef,
  {community, policy}: {community?: CommunityRef; policy?: Policy} = {},
): boolean {
  if (space.spaceType !== SPACE_TYPE) return false
  if (isCommunitySpace(space)) {
    return (
      !!community &&
      !!policy &&
      checkCommunityPolicy(space, community, policy) === undefined &&
      generator.service === community.app
    )
  }
  if (isEveryoneSpace(space)) {
    return (
      policy?.kind === 'managed' &&
      policy.publishPolicy &&
      generator.service === policy.managingApp
    )
  }
  return isValidTid(space.skey) || space.skey === FOLLOWERS_SKEY
}

/**
 * Whether a hidden status shows at `now`: its value is one this version
 * knows (`STATUS_LIVE`), and it's current: before `createdAt` plus
 * `durationMinutes`, or plus `defaultMinutes`, the reader's own limit,
 * without one. Who may see it is the profile's audience, decided by the
 * serving app.
 */
export function statusShows(
  status: Status,
  now: Date,
  defaultMinutes: number,
): boolean {
  if (status.status !== STATUS_LIVE) return false
  const created = Date.parse(status.createdAt)
  if (Number.isNaN(created)) return false
  const minutes = status.durationMinutes ?? defaultMinutes
  return now.getTime() < created + minutes * 60_000
}
