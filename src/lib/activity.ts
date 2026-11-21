import type {ProfileDetailed} from '../types'

/* Post alerts: when the bell shows, and how its two switches move together. */
export type Flags = {post: boolean; reply: boolean}
export const OFF: Flags = {post: false, reply: false}

type Associated = {activitySubscription?: {allowSubscriptions?: string}; chat?: {allowIncoming?: string}}

/** the shared subscriptionsAllowed: followers (the default) or mutuals, never none. */
export function bellAllowed(p: ProfileDetailed): boolean {
  const allow = ((p as {associated?: Associated}).associated?.activitySubscription?.allowSubscriptions) ?? 'followers'
  if (allow === 'followers') return !!p.viewer?.following
  if (allow === 'mutuals') return !!p.viewer?.following && !!p.viewer?.followedBy
  return false
}

/** the shared onChange: replies need posts; turning posts off turns both off. */
export function nextFlags(old: Flags, change: Partial<Flags>): Flags {
  if (change.reply && !old.reply) return {post: true, reply: true}
  if (change.post === false && old.post) return OFF
  return {...old, ...change}
}
