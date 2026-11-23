import {RichText} from '@bsky/sdk/richtext'
import {createRoot, createSignal} from 'solid-js'

import {chat} from '../lexicons'
import type {Facet, ProfileBasic} from '../types'
import type {Bridge} from './bridge'

/*
 * Chat, through the chat service as the shared code reaches it (the bridge's chat
 * client, proxied to the chat service). the shared chat is Bluesky's own, so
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

export function startChatUnreadPolling(bridge: Bridge): () => void {
  /* A sign-in without chat's permission would only be refused. */
  if (!bridge.chatAllowed) return () => {}
  let stopped = false
  const tick = async () => {
    try {
      const r = await listConvos(bridge, 'accepted')
      if (!stopped) unread.setCount(unreadTotal(r.convos))
    } catch {
      /* Chat may be off for this account; the badge just stays as it was. */
    }
  }
  void tick()
  const id = setInterval(() => document.visibilityState === 'visible' && void tick(), 60_000)
  return () => {
    stopped = true
    clearInterval(id)
  }
}

/** Refresh the badge now (after reading a conversation). */
export function refreshChatUnread(bridge: Bridge) {
  void listConvos(bridge, 'accepted').then(
    (r) => unread.setCount(unreadTotal(r.convos)),
    () => {},
  )
}

/** A conversation's name: a group's own, else the other members'. */
export function convoTitle(c: Convo, me: string) {
  if (c.kind?.$type === 'chat.bsky.convo.defs#groupConvo' && c.kind.name) return c.kind.name
  const others = c.members.filter((m) => m.did !== me)
  return others.map((m) => m.displayName?.trim() || m.handle).join(', ') || 'Just you'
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
