import {fetchFallbackPage} from '#/horizon/notifications/grouped-fallback'
import {fetchPrivateNotificationsPage} from '#/horizon/private/notifications/page'
import {countPrivateOnlyUnread, markPrivateNotificationsSeen} from '#/horizon/private/notifications/unread'
import {fetchHiddenNotificationsPage} from '#/horizon/umbrae/notifications-page'
import {getHiddenUnreadCount, updateHiddenSeen} from '#/horizon/umbrae/read'

import {app} from '../lexicons'
import {serverNow} from '../lib/server-clock'
import type {PostView, ProfileBasic} from '../types'
import type {Bridge} from './bridge'
import {markPrivateSeen, privateNotificationsPage, privateUnreadCount} from './private-reading'
import {umbraeReadable} from './umbrae'

/*
 * Notifications, read two ways, both in the core grouped shape:
 * - Public: the core `fetchFallbackPage`, which reads listNotifications and
 *   groups and hydrates on the client with the stock grouping.
 * - Kryphocron: the core `fetchPrivateNotificationsPage` from prism (replies,
 *   quotes, mentions on kryphocron posts, and likes and reposts of them).
 * - Hidden (Umbrae): the shared `fetchHiddenNotificationsPage` from prism
 *   (replies, quotes, mentions, likes and reposts in the reader's groups),
 *   in-app only: hidden activity never goes to a phone push.
 * Marking seen and the unread count follow the shared code too.
 */
export type ParentPost = {type: 'post'; post: PostView} | {type: 'blocked'} | {type: 'notFound'}

export type NotificationView = {
  id: string
  isRead: boolean
  indexedAt: string
  type: string
  count?: number
  actors?: ProfileBasic[]
  actor?: ProfileBasic
  post?: PostView
  posts?: PostView[]
  parent?: ParentPost
  items?: Array<{actor: ProfileBasic; post: PostView; parent?: ParentPost}>
  generator?: {displayName: string; uri: string}
  starterPack?: {record?: {name?: string}}
  /** A `communityInvite`: the community, and the invitation as it stands now. */
  community?: {app: string; key: string; name?: string}
  invitation?: {role?: 'reader' | 'writer'; state: 'pending' | 'joined' | 'declined' | 'withdrawn'; updatedAt?: string}
}

type InviteItem = {
  /** Only when the moderator chose to be named. */
  author?: {did: string; handle: string}
  profile?: ProfileBasic
  indexedAt: string
  isRead: boolean
  community: {app: string; key: string; name?: string}
  invitation: NonNullable<NotificationView['invitation']>
}

/** An invitation as a notification row of its own (it isn't a stock notification). */
function inviteView(n: InviteItem): NotificationView {
  return {
    id: `invite ${n.community.app} ${n.community.key} ${n.indexedAt}`,
    type: 'communityInvite',
    isRead: n.isRead,
    indexedAt: n.indexedAt,
    ...(n.author ? {actor: n.profile ?? ({did: n.author.did, handle: n.author.handle} as ProfileBasic)} : {}),
    community: n.community,
    invitation: n.invitation,
  }
}

export type NotificationsPage = {notifications: NotificationView[]; cursor?: string; seenAt?: string; requestedAt: number}

export type NotificationsMode = 'public' | 'kryphocron' | 'hidden'

/** The pills: the public grouped feeds, and the kryphocron view's tabs. */
export type PublicFilter = 'all' | 'people-i-follow' | 'conversations' | 'likes' | 'followers' | 'activity'
export type KryphocronFilter = 'all' | 'replies' | 'likes' | 'activity'
export type NotificationsFilter = PublicFilter | KryphocronFilter

export const PUBLIC_FILTERS: Array<{key: PublicFilter; label: string}> = [
  {key: 'all', label: 'All'},
  {key: 'people-i-follow', label: 'People I follow'},
  {key: 'conversations', label: 'Replies'},
  {key: 'likes', label: 'Likes'},
  {key: 'followers', label: 'Follows'},
  {key: 'activity', label: 'Post alerts'},
]

const LIKE_REASONS = ['like', 'like-via-repost']
const LIKE_TYPES = new Set(['like', 'likeViaRepost', 'multiPostLike', 'multiPostLikeViaRepost'])

/** All, Replies and Likes, and Activity while prism lists activity subscriptions. */
export function kryphocronFilters(activity: boolean): Array<{key: KryphocronFilter; label: string}> {
  const tabs: Array<{key: KryphocronFilter; label: string}> = [
    {key: 'all', label: 'All'},
    {key: 'replies', label: 'Replies'},
    {key: 'likes', label: 'Likes'},
  ]
  if (activity) tabs.push({key: 'activity', label: 'Activity'})
  return tabs
}

/** The Umbrae tab's cursor: Umbrae's place and the Private account's (null once one is done). */
function readBoth(cursor: string | undefined): {h?: string | null; p?: string | null} {
  if (!cursor) return {}
  if (!cursor.startsWith('both:')) return {h: cursor, p: null}
  try {
    const v = JSON.parse(cursor.slice(5)) as {h?: string | null; p?: string | null}
    return {h: v.h ?? null, p: v.p ?? null}
  } catch {
    return {h: null, p: null}
  }
}

export async function fetchNotificationsPage(
  bridge: Bridge,
  mode: NotificationsMode,
  cursor?: string,
  filter: NotificationsFilter = 'all',
): Promise<NotificationsPage> {
  /* On the site's clock, so a fast or slow computer clock doesn't skew what's marked seen. */
  const requestedAt = serverNow()
  const viewerDid = bridge.clients.did
  if (mode === 'hidden') {
    if (!umbraeReadable()) return {notifications: [], requestedAt}
    /* Umbrae's, and your Private account's when you have one: one cursor carries both places. */
    const at = readBoth(cursor)
    const [page, own] = await Promise.all([
      at.h === null ? undefined : (fetchHiddenNotificationsPage({cursor: at.h, viewerDid, requestedAt}) as unknown as Promise<NotificationsPage & {invites?: InviteItem[]}>),
      at.p === null ? undefined : privateNotificationsPage(at.p, undefined).catch(() => undefined),
    ])
    const seenAt = page?.seenAt
    const mine = own?.notifications ?? []
    const invites = (page?.invites ?? []).map(inviteView)
    const notifications = [...(page?.notifications ?? []), ...invites, ...(mine as unknown as NotificationView[])].sort((a, b) => b.indexedAt.localeCompare(a.indexedAt))
    const next = {h: page ? (page.cursor ?? null) : null, p: own ? (own.cursor ?? null) : null}
    return {
      notifications,
      ...(seenAt ? {seenAt} : {}),
      requestedAt,
      ...(next.h !== null || next.p !== null ? {cursor: `both:${JSON.stringify(next)}`} : {}),
    }
  }
  if (mode === 'kryphocron') {
    const source = bridge.source()
    if (!source) return {notifications: [], requestedAt}
    const tab = filter === 'replies' || filter === 'activity' ? filter : 'all'
    const page = (await fetchPrivateNotificationsPage({source, tab, cursor, viewerDid, requestedAt})) as unknown as NotificationsPage
    /* Likes: the All list's likes (the kryphocron list has no likes tab of its own). */
    return filter === 'likes' ? {...page, notifications: page.notifications.filter((n) => LIKE_TYPES.has(n.type))} : page
  }
  const page = await fetchFallbackPage({
    client: bridge.clients.appviewClient,
    /* Likes are All, asked for by their reasons alone. */
    feed: (filter === 'likes' || !PUBLIC_FILTERS.some((f) => f.key === filter) ? 'all' : filter) as Exclude<PublicFilter, 'likes'>,
    ...(filter === 'likes' ? {reasons: LIKE_REASONS} : {}),
    viewerDid,
    requestedAt,
    cursor,
    /* The page's cursor carries the fallback prefix; listNotifications takes the bare one. */
    listCursor: cursor?.replace(/^horizon-list:/, ''),
  })
  return page as unknown as NotificationsPage
}

/** Mark notifications seen up to a first page's request time. True once the server took it. */
export async function markSeen(bridge: Bridge, mode: NotificationsMode, requestedAt: number): Promise<boolean> {
  const {appviewClient, pdsClient, prismClient, did, queryClient} = bridge.clients
  if (mode === 'hidden') {
    /* Private-account notifications are marked seen with them. */
    void markPrivateSeen(new Date(requestedAt).toISOString())
    return updateHiddenSeen(pdsClient, new Date(requestedAt).toISOString()).then(
      () => true,
      () => false,
    )
  }
  if (mode === 'kryphocron') {
    return markPrivateNotificationsSeen(queryClient as never, {prism: prismClient, did, requestedAt})
  }
  try {
    await appviewClient.call(app.bsky.notification.updateSeen, {seenAt: new Date(requestedAt).toISOString()} as never)
    return true
  } catch {
    /* The badge stays until the next open. */
    return false
  }
}

/** Unread counts for the nav badge: public from the AppView, kryphocron-only and Umbrae from prism. `hiddenAtLeast`: the Umbrae count is a floor. */
export async function unreadCounts(bridge: Bridge): Promise<{public: number; kryphocron: number; hidden: number; hiddenAtLeast?: boolean}> {
  const {appviewClient, pdsClient} = bridge.clients
  const [pub, kryph, hidden, own] = await Promise.all([
    appviewClient
      .call(app.bsky.notification.getUnreadCount, {})
      .then((r) => (r as {count: number}).count)
      .catch(() => 0),
    bridge.source()
      ? countPrivateOnlyUnread(bridge.source()!.prism)
          .then((items) => items.length)
          .catch(() => 0)
      : Promise.resolve(0),
    umbraeReadable() ? getHiddenUnreadCount(pdsClient).catch(() => 0) : Promise.resolve(0),
    umbraeReadable() ? privateUnreadCount() : Promise.resolve({count: 0, atLeast: false}),
  ])
  return {public: pub, kryphocron: kryph, hidden: hidden + own.count, ...(own.atLeast ? {hiddenAtLeast: true} : {})}
}
