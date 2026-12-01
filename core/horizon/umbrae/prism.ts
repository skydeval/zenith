/*
 * prism's Umbrae methods, called directly (Umbrae design §6.1):
 *
 * - straight at prism with a service token from the account's own PDS, never
 *   through the PDS proxy, so the PDS never sees an answer;
 * - with `Atproto-Umbrae-Direct: 1`, which prism needs before it answers as
 *   for a member. Only this module sets it, and only on a direct call;
 * - methods that carry a hidden-post URI, a group URI or an Umbrae DID are
 *   POSTs with a JSON body, so those values stay out of access logs.
 *
 * Tokens come from `prism-direct.ts`'s cache (one per method, in memory and
 * on the device, dropped on sign-out and account switch). Nothing an answer
 * carries is stored or logged here.
 */

import {type Client} from '@atproto/lex'
import {type NsidString} from '@atproto/syntax'

import {networkAwareFetch} from '#/state/session/network'
import {PRISM_URL} from '#/horizon/routing/prism'
import {getDirectPrismToken} from '#/horizon/routing/prism-direct'
import {containsSpaceUri} from './rules/uri'
import {upgradeAddresses} from './upgrade-answers'

export const UMBRAE_DIRECT_HEADER = 'Atproto-Umbrae-Direct'

/** prism's Umbrae methods. */
export const UMBRAE_METHODS = {
  putDelegations: 'app.nearhorizon.umbrae.putDelegations',
  getSpaces: 'app.nearhorizon.umbrae.getSpaces',
  getFeed: 'app.nearhorizon.umbrae.getFeed',
  getAuthorFeed: 'app.nearhorizon.umbrae.getAuthorFeed',
  listNotifications: 'app.nearhorizon.umbrae.listNotifications',
  getUnreadCount: 'app.nearhorizon.umbrae.getUnreadCount',
  updateSeen: 'app.nearhorizon.umbrae.updateSeen',
  getNotificationPrefs: 'app.nearhorizon.umbrae.getNotificationPrefs',
  putNotificationPrefs: 'app.nearhorizon.umbrae.putNotificationPrefs',
  getBookmarks: 'app.nearhorizon.umbrae.getBookmarks',
  getPosts: 'app.nearhorizon.umbrae.getPosts',
  getPostGates: 'app.nearhorizon.umbrae.getPostGates',
  getPostThread: 'app.nearhorizon.umbrae.getPostThread',
  getBlob: 'app.nearhorizon.umbrae.getBlob',
  getHiddenPost: 'app.nearhorizon.umbrae.getHiddenPost',
  getReplies: 'app.nearhorizon.umbrae.getReplies',
  getReplyCounts: 'app.nearhorizon.umbrae.getReplyCounts',
  getLabelers: 'app.nearhorizon.umbrae.getLabelers',
  getLabelerImage: 'app.nearhorizon.umbrae.getLabelerImage',
  getLabels: 'app.nearhorizon.umbrae.getLabels',
  getProfiles: 'app.nearhorizon.umbrae.getProfiles',
  getProfileImage: 'app.nearhorizon.umbrae.getProfileImage',
  getFollows: 'app.nearhorizon.umbrae.getFollows',
  // Umbrae v0.7.0 (prism design umbrae-communities-v1).
  getCommunities: 'app.nearhorizon.umbrae.getCommunities',
  getCommunityFeeds: 'app.nearhorizon.umbrae.getCommunityFeeds',
  getCommunityFeed: 'app.nearhorizon.umbrae.getCommunityFeed',
  getFeedPosts: 'app.nearhorizon.umbrae.getFeedPosts',
  getMyProfileCopies: 'app.nearhorizon.umbrae.getMyProfileCopies',
  getLists: 'app.nearhorizon.umbrae.getLists',
  getList: 'app.nearhorizon.umbrae.getList',
  getListSubscriptions: 'app.nearhorizon.umbrae.getListSubscriptions',
  // Umbrae v0.10.6.
  getVerifications: 'app.nearhorizon.umbrae.getVerifications',
  getFeedGenerators: 'app.nearhorizon.umbrae.getFeedGenerators',
  getStarterPacks: 'app.nearhorizon.umbrae.getStarterPacks',
  getStarterPack: 'app.nearhorizon.umbrae.getStarterPack',
  getListOptOuts: 'app.nearhorizon.umbrae.getListOptOuts',
  // Public posts by accounts followed hidden (hidden-following-feed-v1).
  getFollowingTimeline: 'app.nearhorizon.umbrae.getFollowingTimeline',
} as const satisfies Record<string, NsidString>

export type UmbraeMethod = (typeof UMBRAE_METHODS)[keyof typeof UMBRAE_METHODS]

/**
 * A failed Umbrae call: the HTTP status and the XRPC error name. Carries no
 * part of the request.
 */
export class UmbraeCallError extends Error {
  constructor(
    readonly status: number,
    readonly error: string | undefined,
  ) {
    super(`Umbrae call failed: ${status}${error ? ` ${error}` : ''}`)
    this.name = 'UmbraeCallError'
  }

  /** prism's Umbrae switch is off. */
  get notEnabled(): boolean {
    return this.status === 501 || this.error === 'MethodNotImplemented'
  }
}

type CallInit =
  | {method: 'GET'; params?: Record<string, string>}
  | {method: 'POST'; body: unknown}

async function send(
  pdsClient: Client,
  lxm: UmbraeMethod,
  init: CallInit,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const url = new URL(`/xrpc/${lxm}`, PRISM_URL)
  if (init.method === 'GET') {
    for (const [k, v] of Object.entries(init.params ?? {})) {
      // No group or hidden-post address in a URL to prism.
      if (containsSpaceUri(v)) throw new UmbraeCallError(0, 'AddressInUrl')
      url.searchParams.set(k, v)
    }
  }
  const attempt = async (fresh: boolean) => {
    const token = await getDirectPrismToken(pdsClient, lxm, {fresh})
    const headers = new Headers({
      authorization: `Bearer ${token}`,
      [UMBRAE_DIRECT_HEADER]: '1',
    })
    if (init.method === 'POST') headers.set('content-type', 'application/json')
    return fetchImpl(url, {
      method: init.method,
      headers,
      ...(init.method === 'POST' ? {body: JSON.stringify(init.body)} : {}),
    })
  }
  const response = await attempt(false)
  // One retry with a fresh token, as the direct client does.
  return response.status === 401 ? attempt(true) : response
}

async function errorOf(response: Response): Promise<UmbraeCallError> {
  let error: string | undefined
  try {
    const body: unknown = await response.json()
    if (body && typeof body === 'object' && 'error' in body) {
      error = typeof body.error === 'string' ? body.error : undefined
    }
  } catch {
    // No JSON body.
  }
  return new UmbraeCallError(response.status, error)
}

/**
 * Call an Umbrae method directly at prism and read its JSON answer.
 */
export async function umbraeCall<T>(
  pdsClient: Client,
  lxm: UmbraeMethod,
  init: CallInit,
  {fetchImpl = networkAwareFetch}: {fetchImpl?: typeof fetch} = {},
): Promise<T> {
  const response = await send(pdsClient, lxm, init, fetchImpl)
  if (!response.ok) throw await errorOf(response)
  return upgradeAddresses((await response.json()) as T)
}

/**
 * Call an Umbrae method whose answer is bytes (`getBlob`,
 * `getLabelerImage`). The bytes are returned in memory only.
 */
export async function umbraeCallBytes(
  pdsClient: Client,
  lxm: UmbraeMethod,
  init: CallInit,
  {fetchImpl = networkAwareFetch}: {fetchImpl?: typeof fetch} = {},
): Promise<{bytes: ArrayBuffer; type: string}> {
  const response = await send(pdsClient, lxm, init, fetchImpl)
  if (!response.ok) throw await errorOf(response)
  return {
    bytes: await response.arrayBuffer(),
    type: response.headers.get('content-type') ?? 'application/octet-stream',
  }
}
