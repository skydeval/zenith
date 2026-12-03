/*
 * The moderation inbox's words: report reasons, where a report stands, what
 * it was about, your standing, and what was done to your content. Kept free
 * of the UI so it can be tested.
 */
import {REPORT_CATEGORIES} from './report'

const OLD_REASONS: Record<string, string> = {
  reasonSpam: 'Spam',
  reasonViolation: 'Breaking site rules',
  reasonMisleading: 'Misleading',
  reasonSexual: 'Unwanted sexual content',
  reasonRude: 'Anti-social behavior',
  reasonOther: 'Other',
  reasonAppeal: 'Appeal',
}

/** A report reason in words, from either form of its reason type. */
export function reasonLabel(reasonType: string): string {
  for (const cat of REPORT_CATEGORIES) for (const o of cat.options) if (o.reason === reasonType) return o.title
  const key = reasonType.split('#')[1] ?? reasonType
  return OLD_REASONS[key] ?? 'Other'
}

const ACTION_TAKEN: Record<string, string> = {
  contentRemoved: 'Content removed',
  contentRestored: 'Content restored',
  accountSuspended: 'Account suspended',
  accountTakedown: 'Account taken down',
  accountRestored: 'Account restored',
  labelApplied: 'Label applied',
  labelRemoved: 'Label removed',
  communicationSent: 'Message sent',
  reportingRestricted: 'Reporting restricted',
  credentialsRevoked: 'Sign-ins revoked',
}

/** Where a report stands, in words. */
export function reportStatusLabel(status: string, lastActionTaken?: string, outcome?: string): string {
  if (outcome === 'noAction') return 'Reviewed, no action taken'
  if (lastActionTaken) return ACTION_TAKEN[lastActionTaken] ?? 'Action taken'
  if (outcome === 'actionTaken') return 'Action taken'
  if (status === 'pending') return 'Awaiting review'
  return 'Report resolved'
}

/** What kind of thing a subject is, from its address. */
export function subjectKind(subject: {$type?: string; did?: string; uri?: string}): 'account' | 'post' | 'list' | 'feed' | 'starterPack' | 'message' | 'conversation' | 'record' {
  if (subject.$type?.endsWith('#messageRef')) return 'message'
  if (subject.$type?.endsWith('#convoRef')) return 'conversation'
  if (!subject.uri) return 'account'
  const collection = subject.uri.startsWith('at:space/') ? subject.uri.split('/').slice(-2, -1)[0] : subject.uri.split('/')[3]
  if (collection === 'app.bsky.actor.profile') return 'account'
  if (collection?.endsWith('.post') || collection?.endsWith('feed.post')) return 'post'
  if (collection === 'app.bsky.graph.list' || collection?.endsWith('.list')) return 'list'
  if (collection === 'app.bsky.feed.generator') return 'feed'
  if (collection === 'app.bsky.graph.starterpack') return 'starterPack'
  return 'record'
}

const KIND_NAME: Record<ReturnType<typeof subjectKind>, string> = {
  account: 'Account',
  post: 'Post',
  list: 'List',
  feed: 'Feed',
  starterPack: 'Starter pack',
  message: 'Message',
  conversation: 'Conversation',
  record: 'Item',
}

/** "Post", "Account", … for a subject. */
export function subjectKindName(subject: {$type?: string; did?: string; uri?: string}): string {
  return KIND_NAME[subjectKind(subject)]
}

/** The account a subject belongs to: its DID, or its address's repo. */
export function subjectOwner(subject: {did?: string; uri?: string}): string | undefined {
  if (subject.did) return subject.did
  const uri = subject.uri ?? ''
  /* at:space/{space owner}/{type}/{key}/{author}/{collection}/{rkey}, or at://{author}/{collection}/{rkey}. */
  const author = uri.startsWith('at:space/') ? uri.split('/')[4] : uri.startsWith('at://') ? uri.slice(5).split('/')[0] : undefined
  return author?.startsWith('did:') ? author : undefined
}

/** Your standing with a service, in words. */
export function standingLabel(standing: string): {title: string; detail: string} {
  if (standing === 'warning') return {title: 'Warning', detail: 'Your account has had moderation actions. More could limit it.'}
  if (standing === 'atRisk') return {title: 'At risk', detail: 'Your account is close to being suspended.'}
  return {title: 'Good standing', detail: 'No recent moderation actions affect your account.'}
}

/** What was done to something of yours, as a heading. */
export function enforcementHeading(state: string, kind: string, expiresAt?: string, appeal?: {state: string; outcome?: string}): string {
  if (appeal?.state === 'pending') return 'Appeal under review'
  if (appeal?.state === 'resolved') return appeal.outcome === 'approved' ? 'Appeal approved' : appeal.outcome === 'denied' ? 'Appeal denied' : 'Appeal resolved'
  const thing = kind === 'post' ? 'post' : 'content'
  if (state === 'suspended') return expiresAt ? `Your account is suspended until ${new Date(expiresAt).toLocaleString()}` : 'Your account was suspended'
  if (state === 'takendown') return kind === 'account' ? 'Your account was taken down' : `Your ${thing} was removed`
  if (state === 'removed') return `Your ${thing} was removed`
  if (state === 'labeled') return kind === 'account' ? 'A label was added to your account' : `A label was added to your ${thing}`
  return kind === 'account' ? 'An action on your account was reversed' : `An action on your ${thing} was reversed`
}

/** What an appeal's outcome means. */
export function appealSummary(appeal?: {state: string; outcome?: string}): string | undefined {
  if (!appeal || appeal.state === 'none') return undefined
  if (appeal.state === 'pending') return 'A moderator will review your appeal.'
  if (appeal.outcome === 'approved') return 'A moderator reviewed your appeal and reversed the decision.'
  if (appeal.outcome === 'denied') return 'A moderator reviewed your appeal and kept the decision.'
  if (appeal.state === 'expired') return 'The time to appeal this has passed.'
  return 'Your appeal was reviewed.'
}

/** Where a reported account and record stand now, apart from the report's outcome: one line each. */
export function subjectStatusLabels(accountStatus?: {hosting?: string; enforcement?: string}, subjectStatus?: {deleted?: boolean; takendown?: boolean}): string[] {
  const out: string[] = []
  const states = new Set([accountStatus?.enforcement, accountStatus?.hosting])
  if (states.has('takendown')) out.push('Account taken down')
  if (states.has('suspended')) out.push('Account suspended')
  if (accountStatus?.hosting === 'deleted') out.push('Account deleted')
  else if (accountStatus?.hosting === 'deactivated') out.push('Account deactivated')
  if (subjectStatus?.takendown) out.push('Content taken down by moderation')
  if (subjectStatus?.deleted) out.push('Content deleted')
  return out
}

/**
 * The words of a reported record as the moderation service kept them, for
 * when it can't be shown live (deleted or taken down): a post's text, a
 * feed's or list's or starter pack's name and description.
 */
export function recordSnapshotText(uri: string | undefined, record: unknown): {title?: string; text?: string} | undefined {
  if (!uri || !record || typeof record !== 'object') return undefined
  const r = record as Record<string, unknown>
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : undefined)
  const collection = uri.split('/')[3]
  if (collection === 'app.bsky.feed.post') return str(r.text) ? {text: str(r.text)} : undefined
  if (collection === 'app.bsky.feed.generator') return str(r.displayName) || str(r.description) ? {title: str(r.displayName), text: str(r.description)} : undefined
  if (collection === 'app.bsky.graph.list' || collection === 'app.bsky.graph.starterpack') return str(r.name) || str(r.description) ? {title: str(r.name), text: str(r.description)} : undefined
  return undefined
}
