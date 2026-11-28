/*
 * Requests to see an account's followers-only hidden posts (Umbrae v0.4.2
 * §1: app-level, never public). They travel through Horizon's push service,
 * sent signed in through the account's PDS like feedback: only the
 * requested account can list them, and the requester can only ask whether
 * theirs is still waiting. Nothing about a request is written to any repo,
 * public or hidden, and prism never sees one.
 *
 * Approving adds the requester to the account's followers group (its own
 * PDS), then tells the service to drop the request; declining only drops it.
 */

import {type Client} from '@atproto/lex'

import {nearhorizon} from '#/horizon/lexicons'
import {HORIZON_PUSH_SERVICE} from '#/horizon/push/config'
import {approveFollowers} from './followers'

const via = {service: HORIZON_PUSH_SERVICE}

export type IncomingRequest = {requester: string; createdAt: string}

/** Ask to follow `subject`'s followers-only posts. */
export async function requestToFollow(
  pdsClient: Client,
  subject: string,
): Promise<void> {
  await pdsClient.call(nearhorizon.followRequestCreate, {subject}, via)
}

/** Withdraw a request. */
export async function cancelFollowRequest(
  pdsClient: Client,
  subject: string,
): Promise<void> {
  await pdsClient.call(nearhorizon.followRequestCancel, {subject}, via)
}

/** Whether my request to `subject` is still waiting. */
export async function isFollowRequested(
  pdsClient: Client,
  subject: string,
): Promise<boolean> {
  const out = await pdsClient.call(nearhorizon.followRequestGet, {subject}, via)
  return out.requested
}

/** Requests waiting for me, newest first. */
export async function listIncomingRequests(
  pdsClient: Client,
  cursor?: string,
): Promise<{items: IncomingRequest[]; cursor?: string}> {
  const out = await pdsClient.call(
    nearhorizon.followRequestListIncoming,
    {limit: 100, ...(cursor ? {cursor} : {})},
    via,
  )
  const items = out.items.flatMap(item => {
    const {requester, createdAt} = item as Record<string, unknown>
    return typeof requester === 'string' &&
      requester.startsWith('did:') &&
      typeof createdAt === 'string'
      ? [{requester, createdAt}]
      : []
  })
  return {items, ...(out.cursor ? {cursor: out.cursor} : {})}
}

/**
 * Answer a request to me. Approving makes the requester a follower first,
 * so a failure there leaves the request waiting to try again.
 */
export async function answerFollowRequest(
  pdsClient: Client,
  did: string,
  requester: string,
  approved: boolean,
): Promise<void> {
  if (approved) await approveFollowers(pdsClient, did, [requester])
  await pdsClient.call(
    nearhorizon.followRequestResolve,
    {requester, approved},
    via,
  )
}
