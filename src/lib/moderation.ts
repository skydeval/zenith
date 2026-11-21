import type {Label, ProfileBasic} from '../types'

/*
 * Minimal label handling for the read-only shell. The AppView already drops
 * muted and blocked accounts from the timeline; this covers what it leaves to
 * the client. The full moderation model (labeler subscriptions, user
 * preferences, kryphocron labelers) comes across with the shared core.
 */
const HIDE = new Set(['!hide', '!takedown', '!suspend'])
const MEDIA = new Set(['porn', 'sexual', 'nudity', 'graphic-media', 'gore'])
const WARN = new Set(['!warn'])

export type Decision = {hide: boolean; blurMedia: boolean; warn: boolean}

export function moderate(post: Label[] | undefined, author: ProfileBasic): Decision {
  const vals = [...(post ?? []), ...(author.labels ?? [])].map((l) => l.val)
  return {
    hide: vals.some((v) => HIDE.has(v)),
    blurMedia: vals.some((v) => MEDIA.has(v)),
    warn: vals.some((v) => WARN.has(v)),
  }
}
