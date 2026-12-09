import {RichText} from '@bsky/sdk/richtext'
import {createRoot, createSignal} from 'solid-js'

import {chat} from '../lexicons'
import type {Facet, ProfileBasic} from '../types'
import type {Bridge} from './bridge'
import {recovered} from '../state/missing-profiles'

/*
 * Chat, through the chat service (the bridge's chat
 * client, proxied to the chat service). The chat is Bluesky's own, so
 * these are the stock calls.
 */
export type Reaction = {value: string; sender: {did: string}; createdAt: string}
export type Message = {
  $type?: string
  id: string
  rev: string
  text: string
  facets?: Facet[]
  embed?: {$type: string; record?: unknown}
  sender: {did: string}
  sentAt: string
  reactions?: Reaction[]
}
export type Convo = {
  id: string
  rev: string
  members: ProfileBasic[]
  lastMessage?: Message | {$type: string}
  unreadCount: number
  muted: boolean
  status?: 'request' | 'accepted' | string
  kind?: {$type: string; name?: string}
}

type Call = (m: unknown, input?: unknown) => Promise<unknown>
const callOf = (bridge: Bridge) => bridge.chatClient.call.bind(bridge.chatClient) as unknown as Call

export async function listConvos(bridge: Bridge, status: 'accepted' | 'request', cursor?: string) {
  const r = (await callOf(bridge)(chat.bsky.convo.listConvos, {limit: 30, cursor, status} as never)) as {convos: Convo[]; cursor?: string}
  return r
}

/** Up to the 100 most recent group chats you're in (for finding one by its name). */
export async function listGroupConvos(bridge: Bridge) {
  const r = (await callOf(bridge)(chat.bsky.convo.listConvos, {limit: 100, status: 'accepted', kind: 'group'} as never)) as {convos: Convo[]}
  return r.convos.filter(isGroup)
}

export async function getConvo(bridge: Bridge, convoId: string) {
  return ((await callOf(bridge)(chat.bsky.convo.getConvo, {convoId})) as {convo: Convo}).convo
}

/** Newest first, as the service pages them. */
export async function getMessages(bridge: Bridge, convoId: string, cursor?: string) {
  return (await callOf(bridge)(chat.bsky.convo.getMessages, {convoId, limit: 50, cursor} as never)) as {messages: Message[]; cursor?: string}
}

/** Links and tags become facets, as a message's text is sent. */
export async function sendMessage(bridge: Bridge, convoId: string, text: string, embed?: unknown) {
  const rt = new RichText({text: text.trim()})
  rt.detectFacetsWithoutResolution()
  return (await callOf(bridge)(chat.bsky.convo.sendMessage, {
    convoId,
    message: {text: rt.text, facets: rt.facets, ...(embed ? {embed} : {})},
  } as never)) as Message
}

export const markRead = (bridge: Bridge, convoId: string, messageId?: string) =>
  callOf(bridge)(chat.bsky.convo.updateRead, {convoId, messageId} as never)
export const acceptConvo = (bridge: Bridge, convoId: string) => callOf(bridge)(chat.bsky.convo.acceptConvo, {convoId})
export const leaveConvo = (bridge: Bridge, convoId: string) => callOf(bridge)(chat.bsky.convo.leaveConvo, {convoId})
export const muteConvo = (bridge: Bridge, convoId: string, mute: boolean) =>
  mute ? callOf(bridge)(chat.bsky.convo.muteConvo, {convoId}) : callOf(bridge)(chat.bsky.convo.unmuteConvo, {convoId})
export const deleteForMe = (bridge: Bridge, convoId: string, messageId: string) =>
  callOf(bridge)(chat.bsky.convo.deleteMessageForSelf, {convoId, messageId})
export const react = (bridge: Bridge, convoId: string, messageId: string, value: string, on: boolean) =>
  on
    ? callOf(bridge)(chat.bsky.convo.addReaction, {convoId, messageId, value})
    : callOf(bridge)(chat.bsky.convo.removeReaction, {convoId, messageId, value})

export async function convoWith(bridge: Bridge, did: string) {
  return ((await callOf(bridge)(chat.bsky.convo.getConvoForMembers, {members: [did]} as never)) as {convo: Convo}).convo
}

/** Unread messages across unmuted conversations, as the nav badge counts them. */
export function unreadTotal(convos: Convo[]): number {
  let n = 0
  for (const c of convos) if (!c.muted) n += c.unreadCount ?? 0
  return n
}

/* The unread count for the nav badge, kept fresh while the app is open. */
const unread = createRoot(() => {
  const [count, setCount] = createSignal(0)
  return {count, setCount}
})
export const chatUnread = unread.count

/* How often the badge looks for new messages: often while the app is in view, less while it's in the background. */
const CHAT_POLL_MS = 15_000
const CHAT_POLL_HIDDEN_MS = 60_000

/*
 * Unread across your conversations and your message requests (a new
 * message from someone you don't follow is a request), muted ones left out.
 */
async function readUnread(bridge: Bridge): Promise<number> {
  const [accepted, requests] = await Promise.allSettled([listConvos(bridge, 'accepted'), listConvos(bridge, 'request')])
  if (accepted.status === 'rejected' && requests.status === 'rejected') throw accepted.reason
  return (accepted.status === 'fulfilled' ? unreadTotal(accepted.value.convos) : unread.count()) + (requests.status === 'fulfilled' ? unreadTotal(requests.value.convos) : 0)
}

/*
 * The nav badge, kept fresh while the app is open: every 15 s while it's in
 * view, and at once when you come back to it (tab, window or phone).
 */
export function startChatUnreadPolling(bridge: Bridge): () => void {
  /* A sign-in without chat's permission would only be refused. */
  if (!bridge.chatAllowed) return () => {}
  let stopped = false
  let reading = false
  const tick = async () => {
    if (reading || stopped) return
    reading = true
    try {
      const n = await readUnread(bridge)
      if (!stopped) unread.setCount(n)
    } catch {
      /* Chat may be off for this account; the badge just stays as it was. */
    } finally {
      reading = false
    }
  }
  void tick()
  /* In a background tab or window too (less often), so a new message counts in the tab's title while you're elsewhere. */
  let last = Date.now()
  const id = setInterval(() => {
    const every = document.visibilityState === 'visible' ? CHAT_POLL_MS : CHAT_POLL_HIDDEN_MS
    if (Date.now() - last < every - 1000) return
    last = Date.now()
    void tick()
  }, CHAT_POLL_MS)
  const onBack = () => document.visibilityState === 'visible' && void tick()
  document.addEventListener('visibilitychange', onBack)
  window.addEventListener('focus', onBack)
  window.addEventListener('online', onBack)
  return () => {
    stopped = true
    clearInterval(id)
    document.removeEventListener('visibilitychange', onBack)
    window.removeEventListener('focus', onBack)
    window.removeEventListener('online', onBack)
  }
}

/** Refresh the badge now (after reading a conversation). */
export function refreshChatUnread(bridge: Bridge) {
  void readUnread(bridge).then(
    (n) => unread.setCount(n),
    () => {},
  )
}

/** A conversation's name: a group's own, else the other members'. */
export function convoTitle(c: Convo, me: string) {
  if (c.kind?.$type === 'chat.bsky.convo.defs#groupConvo' && c.kind.name) return c.kind.name
  const others = c.members.filter((m) => m.did !== me)
  return others.map((m) => recovered(m)).map((m) => m.displayName?.trim() || m.handle).join(', ') || 'Just you'
}

/* Group chats: make one, rename it, and add or remove members. */
export async function createGroup(bridge: Bridge, name: string, members: string[]) {
  return ((await callOf(bridge)(chat.bsky.group.createGroup, {name, members} as never)) as {convo: Convo}).convo
}
export const editGroup = (bridge: Bridge, convoId: string, name: string) => callOf(bridge)(chat.bsky.group.editGroup, {convoId, name} as never)
export const addMembers = (bridge: Bridge, convoId: string, members: string[]) => callOf(bridge)(chat.bsky.group.addMembers, {convoId, members} as never)
export const removeMembers = (bridge: Bridge, convoId: string, members: string[]) => callOf(bridge)(chat.bsky.group.removeMembers, {convoId, members} as never)
export async function getMembers(bridge: Bridge, convoId: string): Promise<ProfileBasic[]> {
  const out: ProfileBasic[] = []
  let cursor: string | undefined
  for (let i = 0; i < 10; i++) {
    const r = (await callOf(bridge)(chat.bsky.convo.getConvoMembers, {convoId, limit: 100, cursor} as never)) as {members: ProfileBasic[]; cursor?: string}
    out.push(...r.members)
    if (!r.cursor) break
    cursor = r.cursor
  }
  return out
}
export const isGroup = (c: Convo | undefined) => c?.kind?.$type === 'chat.bsky.convo.defs#groupConvo'
