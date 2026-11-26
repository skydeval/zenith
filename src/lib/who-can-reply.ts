import type {AllowSetting} from './settings-edits'

/*
 * The "who can reply" sentence, from a post's threadgate as allow settings
 * (threadgateRecordToAllowUISetting): who may reply, in a fixed wording and
 * order, joined as "a, b, and c".
 */
export function whoCanReplyText(settings: AllowSetting[], authorHandle: string, lists: Array<{uri: string; name: string}> = []): string {
  if (settings.length === 0) return 'This post has an unknown type of threadgate on it. Your app may be out of date.'
  if (settings[0]!.type === 'everybody') return 'Everybody can reply to this post.'
  if (settings[0]!.type === 'nobody') return 'Replies to this post are disabled.'
  const parts = settings
    .map((r) => {
      if (r.type === 'mention') return 'mentioned users'
      if (r.type === 'followers') return `users following @${authorHandle}`
      if (r.type === 'following') return `users followed by @${authorHandle}`
      if (r.type === 'list') {
        const list = lists.find((l) => l.uri === r.list)
        /* No address: an Umbrae thread's list, which prism doesn't name. */
        return list ? `${list.name} members` : r.list ? undefined : 'people on one of their lists'
      }
      return undefined
    })
    .filter((p): p is string => !!p)
  return `Only ${joinAnd(parts)} can reply.`
}

function joinAnd(parts: string[]): string {
  if (parts.length < 2) return parts.join('')
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`
}
