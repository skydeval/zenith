/*
 * The moderation inbox: your reports and what moderators did about your
 * account and content, from each moderation service that has them.
 *
 * - Bluesky's moderation service answers `tools.ozone.inbox.*` for public
 *   reports and actions.
 * - The operator's moderation service (its primary labeler) answers the
 *   same methods for its public and kryphocron reports and actions.
 * - Umbrae reports come from the operator's service's direct route, as a
 *   plain list (status only; no actions, notifications or appeals there).
 *
 * Calls go through the AppView client with the service in the proxy header,
 * as reports do. A service that doesn't answer is left out, never an error
 * for the whole inbox.
 */

import {cairnPrimaryLabeler} from '#/horizon/cairn/primary-labeler'
import {getMyDirectReports} from '#/horizon/member-labelers/reports'
import {getCurrentClients} from '#/horizon/routing/current-clients'
import {tools} from '../lexicons'

/** Bluesky's moderation service. */
export const BSKY_MODERATION = 'did:plc:ar7c4by46qjdydhdevvrndac'

export type InboxLayer = 'public' | 'kryphocron' | 'umbrae'
export type ReportFilter = 'all' | 'pending' | 'resolved' | 'unread'

/** A report as the inbox shows it, from whichever service holds it. */
export type InboxReport = {
  /** The moderation service it went to. */
  src: string
  id: number | string
  isRead: boolean
  reasonType: string
  reason?: string
  status: 'pending' | 'resolved'
  subject: {$type?: string; did?: string; uri?: string; cid?: string}
  createdAt: string
  updatedAt: string
  lastActionTaken?: string
  layer: InboxLayer
  /** The reported record as the service kept it, when it's a record (a report's own view only). */
  record?: unknown
  /** Where the reported account stands now, apart from this report's outcome. */
  accountStatus?: {hosting?: string; enforcement: string}
  /** Where a reported record stands now, when known. */
  subjectStatus?: {deleted?: boolean; takendown: boolean}
}

export type Resolution = {outcome: 'actionTaken' | 'noAction' | 'other' | string; resolvedAt: string; actionTaken?: string}

export type ActionView = {id: number; type: string; scope?: string; labels?: string[]; policies?: {key: string; displayName: string; link: string}[]; createdAt: string; expiresAt?: string; reversedAt?: string}
export type AppealView = {state: 'none' | 'pending' | 'resolved' | 'superseded' | 'expired' | string; outcome?: 'approved' | 'denied' | string; appealedAt?: string; resolvedAt?: string; appealableUntil?: string}
export type Enforcement = {scope?: string; state: 'none' | 'labeled' | 'removed' | 'suspended' | 'takendown' | string; labels?: string[]; expiresAt?: string}

/** Something of yours a moderation service acted on. */
export type ActionedSubject = {
  src: string
  isRead: boolean
  subject: {$type?: string; did?: string; uri?: string; cid?: string}
  createdAt: string
  updatedAt: string
  enforcement: Enforcement
  latestAction?: ActionView
  appeal?: AppealView
  availableActions?: string[]
}

export type ActionedSubjectDetail = ActionedSubject & {actions: ActionView[]; record?: unknown; reports?: {reasonTypes: string[]; firstReportedOn: string; lastReportedOn: string}}

export type AccountStatus = {src: string; standing: 'good' | 'warning' | 'atRisk' | string; expiresAt?: string; updatedAt: string}

type Clients = NonNullable<ReturnType<typeof getCurrentClients>>

/** The services with an inbox for you: Bluesky's, and the operator's when it has a primary. */
export function inboxServices(): string[] {
  const primary = cairnPrimaryLabeler()
  return primary ? [BSKY_MODERATION, primary] : [BSKY_MODERATION]
}

function call<T>(c: Clients, method: unknown, params: unknown, src: string): Promise<T> {
  return c.appviewClient.call(method as never, params as never, {
    service: `${src}#atproto_labeler`,
    validateResponse: false,
    strictResponseProcessing: false,
  } as never) as Promise<T>
}

/* ---- Which layer a report is in ---- */

/* An Umbrae post as a report subject, by its current name or the one the service used before. */
const UMBRAE_POST_REFS = new Set(['tools.cairn.moderation.defs#umbraePostRef', 'tools.cairn.moderation.defs#hiddenPostRef'])

/** A subject's layer: an Umbrae post (its group address), a kryphocron record (its collection), else public. */
export function layerOf(subject: {$type?: string; uri?: string}): InboxLayer {
  if ((subject.$type && UMBRAE_POST_REFS.has(subject.$type)) || subject.uri?.startsWith('at:space/')) return 'umbrae'
  const collection = subject.uri?.split('/')[3]
  if (collection?.startsWith('tools.kryphocron.')) return 'kryphocron'
  return 'public'
}

/* ---- Reports ---- */

type RawReport = Omit<InboxReport, 'layer'>

/** One page of a service's reports. */
async function servicePage(c: Clients, src: string, filter: ReportFilter, cursor?: string): Promise<{reports: InboxReport[]; cursor?: string}> {
  const out = await call<{reports?: RawReport[]; cursor?: string}>(c, tools.ozone.inbox.listReports, {filter, limit: 50, ...(cursor ? {cursor} : {})}, src)
  return {reports: (out.reports ?? []).map((r) => ({...r, src: r.src ?? src, layer: layerOf(r.subject)})), ...(out.cursor ? {cursor: out.cursor} : {})}
}

/** Your Umbrae reports, from the operator's direct route: status only, never unread. */
async function umbraePage(c: Clients, filter: ReportFilter, cursor?: string): Promise<{reports: InboxReport[]; cursor?: string}> {
  const out = (await getMyDirectReports(c.pdsClient, {limit: 50, ...(cursor ? {cursor} : {})})) as {reports?: {id: number | string; labeler: string; reasonType: string; subject: unknown; state: string; createdAt: string; updatedAt?: string}[]; cursor?: string}
  const reports = (out.reports ?? [])
    .map((r): InboxReport => {
      const subject = (r.subject ?? {}) as InboxReport['subject']
      return {
        src: r.labeler,
        id: r.id,
        isRead: true,
        reasonType: r.reasonType,
        status: r.state === 'closed' ? 'resolved' : 'pending',
        subject,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt ?? r.createdAt,
        layer: 'umbrae',
      }
    })
    .filter((r) => (filter === 'pending' ? r.status === 'pending' : filter === 'resolved' ? r.status === 'resolved' : filter === 'unread' ? false : true))
  return {reports, ...(out.cursor ? {cursor: out.cursor} : {})}
}

/** Where each service's list stands: its next cursor, or null once it's read through. */
export type ReportsCursor = Record<string, string | null>

/**
 * A page of your reports in one layer, newest change first, from every
 * service that has them. Pass back `cursor` for the next page; it's
 * undefined once every service is read through.
 */
export async function reportsPage(layer: InboxLayer, filter: ReportFilter, cursor?: ReportsCursor): Promise<{reports: InboxReport[]; cursor?: ReportsCursor}> {
  const c = getCurrentClients()
  if (!c?.did) return {reports: []}
  const primary = cairnPrimaryLabeler()
  const sources: {key: string; read: (cur?: string) => Promise<{reports: InboxReport[]; cursor?: string}>}[] =
    layer === 'umbrae'
      ? primary
        ? [{key: 'umbrae', read: (cur) => umbraePage(c, filter, cur)}]
        : []
      : [
          ...(layer === 'public' ? [{key: BSKY_MODERATION, read: (cur?: string) => servicePage(c, BSKY_MODERATION, filter, cur)}] : []),
          ...(primary ? [{key: primary, read: (cur?: string) => servicePage(c, primary, filter, cur)}] : []),
        ]
  const next: ReportsCursor = {}
  const pages = await Promise.all(
    sources.map(async (s) => {
      const at = cursor?.[s.key]
      if (at === null) return (next[s.key] = null), []
      try {
        const page = await s.read(at)
        next[s.key] = page.cursor ?? null
        return page.reports
      } catch {
        /* This service doesn't answer: left out, not an error for the rest. */
        next[s.key] = null
        return []
      }
    }),
  )
  const reports = pages
    .flat()
    .filter((r) => r.layer === layer)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  const more = Object.values(next).some((v) => v !== null)
  return {reports, ...(more ? {cursor: next} : {})}
}

/** One report and how it was resolved, from the service that holds it. */
export async function reportDetail(src: string, id: number): Promise<{report: InboxReport; resolution?: Resolution}> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  const out = await call<{report: RawReport; resolution?: Resolution}>(c, tools.ozone.inbox.getReport, {id}, src)
  return {report: {...out.report, src: out.report.src ?? src, layer: layerOf(out.report.subject)}, ...(out.resolution ? {resolution: out.resolution} : {})}
}

/* ---- Your account ---- */

/** Your standing with each service that answers. */
export async function accountStatuses(): Promise<AccountStatus[]> {
  const c = getCurrentClients()
  if (!c?.did) return []
  const all = await Promise.all(inboxServices().map((src) => call<AccountStatus>(c, tools.ozone.inbox.getAccountStatus, {}, src).then((s) => ({...s, src: s.src ?? src}), () => undefined)))
  return all.filter((s): s is AccountStatus => !!s)
}

/** What moderators did to your account and content, every service merged, newest change first. */
export async function actionedPage(filter: ReportFilter, cursor?: ReportsCursor): Promise<{subjects: ActionedSubject[]; cursor?: ReportsCursor}> {
  const c = getCurrentClients()
  if (!c?.did) return {subjects: []}
  const next: ReportsCursor = {}
  const pages = await Promise.all(
    inboxServices().map(async (src) => {
      const at = cursor?.[src]
      if (at === null) return (next[src] = null), []
      try {
        const out = await call<{subjects?: ActionedSubject[]; cursor?: string}>(c, tools.ozone.inbox.listActionedSubjects, {filter, limit: 50, ...(at ? {cursor: at} : {})}, src)
        next[src] = out.cursor ?? null
        return (out.subjects ?? []).map((s) => ({...s, src: s.src ?? src}))
      } catch {
        next[src] = null
        return []
      }
    }),
  )
  const subjects = pages.flat().sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  const more = Object.values(next).some((v) => v !== null)
  return {subjects, ...(more ? {cursor: next} : {})}
}

/** One actioned subject with its action history, from its service. */
export async function actionedDetail(src: string, subject: string): Promise<ActionedSubjectDetail> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  const out = await call<ActionedSubjectDetail>(c, tools.ozone.inbox.getActionedSubject, {subject, limit: 50}, src)
  return {...out, src: out.src ?? src}
}

const APPEAL_ERRORS: Record<string, string> = {
  AlreadyAppealed: 'This has already been appealed.',
  AppealWindowExpired: 'The time to appeal this has passed.',
  NotAppealable: 'This can no longer be appealed.',
  InvalidAppealSubject: 'This couldn’t be appealed. Reload it and try again.',
}

/** Appeal what a service did to `subject` (the action `actionId`, when given), with your reason. */
export async function appeal(src: string, subject: ActionedSubject['subject'], reason: string, actionId?: number): Promise<ActionedSubject> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  try {
    return await call<ActionedSubject>(
      c,
      tools.ozone.inbox.appealActionedSubject,
      {subject, reason, ...(actionId ? {action: {$type: 'tools.ozone.inbox.appealActionedSubject#actionRef', id: actionId}} : {})},
      src,
    )
  } catch (e) {
    const code = (e as {error?: string}).error ?? (e instanceof Error ? /\b(AlreadyAppealed|AppealWindowExpired|NotAppealable|InvalidAppealSubject)\b/.exec(e.message)?.[1] : undefined)
    throw new Error((code && APPEAL_ERRORS[code]) ?? 'The appeal couldn’t be sent. Try again.')
  }
}

/* ---- Unread and seen ---- */

export type InboxUnread = {reports: number; subjects: number; accountStatus: number}

/**
 * What's unread across every service: reports, actions on your content, and
 * your standing.
 *
 * A service's unread count counts its notifications, and it writes one only
 * for some moderator actions (resolving or reopening a report, taking or
 * reversing an action): an answer that only acknowledges, comments or
 * escalates writes none, though the report itself is updated. So reports and
 * actions are also counted from the service's own unread lists (anything
 * changed since last seen; a report not yet touched since it was sent
 * doesn't count), and the larger of the two is taken.
 */
export async function inboxUnread(): Promise<InboxUnread> {
  const c = getCurrentClients()
  const none = {reports: 0, subjects: 0, accountStatus: 0}
  if (!c?.did) return none
  const all = await Promise.all(
    inboxServices().map(async (src): Promise<Partial<InboxUnread>> => {
      const [counts, reports, subjects] = await Promise.all([
        call<{unreadCounts?: Partial<InboxUnread>}>(c, tools.ozone.inbox.getUnreadCount, {}, src).then((o) => o.unreadCounts ?? {}, () => ({}) as Partial<InboxUnread>),
        call<{reports?: {createdAt: string; updatedAt: string}[]}>(c, tools.ozone.inbox.listReports, {filter: 'unread', limit: 50}, src).then(
          (o) => (o.reports ?? []).filter((r) => r.updatedAt !== r.createdAt).length,
          () => 0,
        ),
        call<{subjects?: unknown[]}>(c, tools.ozone.inbox.listActionedSubjects, {filter: 'unread', limit: 50}, src).then(
          (o) => (o.subjects ?? []).length,
          () => 0,
        ),
      ])
      return {...counts, reports: Math.max(counts.reports ?? 0, reports), subjects: Math.max(counts.subjects ?? 0, subjects)}
    }),
  )
  return all.reduce<InboxUnread>((sum, u) => ({reports: sum.reports + (u.reports ?? 0), subjects: sum.subjects + (u.subjects ?? 0), accountStatus: sum.accountStatus + (u.accountStatus ?? 0)}), none)
}

/**
 * Your newest 100 Umbrae reports' times. The service keeps no unread count
 * for them (an Umbrae labeler notifies no one), so moderators' answers are
 * found by comparing these with when your reports were last seen
 * ({@link reportsSeenAt}). Undefined when the list can't be read.
 */
export async function umbraeReportTimes(): Promise<{createdAt: string; updatedAt?: string}[] | undefined> {
  const c = getCurrentClients()
  if (!c?.did || !cairnPrimaryLabeler()) return undefined
  try {
    const out = (await getMyDirectReports(c.pdsClient, {limit: 100})) as {reports?: {createdAt: string; updatedAt?: string}[]}
    return (out.reports ?? []).map((r) => ({createdAt: r.createdAt, ...(r.updatedAt ? {updatedAt: r.updatedAt} : {})}))
  } catch {
    return undefined
  }
}

/* Earlier than any report, so asking with it moves nothing. */
const LONG_AGO = '2000-01-01T00:00:00.000Z'

/**
 * When this account last opened its reports, on any device, as the
 * operator's service keeps it. Its updateSeen keeps the later of the stored
 * time and the one sent, and answers with the result, so sending a time
 * long past reads it without changing it. Undefined when never seen or
 * unreadable.
 */
export async function reportsSeenAt(): Promise<string | undefined> {
  const c = getCurrentClients()
  const primary = cairnPrimaryLabeler()
  if (!c?.did || !primary) return undefined
  try {
    const out = await call<{seenAt?: string}>(c, tools.ozone.inbox.updateSeen, {seenAt: LONG_AGO, sections: ['reports']}, primary)
    return out.seenAt && Date.parse(out.seenAt) > Date.parse(LONG_AGO) ? out.seenAt : undefined
  } catch {
    return undefined
  }
}

/** Mark sections seen at every service. Never throws. */
export async function markInboxSeen(sections: ('reports' | 'subjects' | 'accountStatus')[]): Promise<void> {
  const c = getCurrentClients()
  if (!c?.did) return
  const seenAt = new Date().toISOString()
  await Promise.all(inboxServices().map((src) => call(c, tools.ozone.inbox.updateSeen, {seenAt, sections}, src).catch(() => undefined)))
}

/* ---- Notification preferences ---- */

export type InboxPrefs = {reports: boolean; account: boolean; labels: boolean}

/** Each service's notification preferences for the inbox (left out where it doesn't answer). */
export async function inboxPrefs(): Promise<{src: string; prefs: InboxPrefs}[]> {
  const c = getCurrentClients()
  if (!c?.did) return []
  const all = await Promise.all(
    inboxServices().map((src) =>
      call<{preferences?: InboxPrefs}>(c, tools.ozone.inbox.getNotificationPreferences, {}, src).then(
        (o) => (o.preferences ? {src, prefs: o.preferences} : undefined),
        () => undefined,
      ),
    ),
  )
  return all.filter((p): p is {src: string; prefs: InboxPrefs} => !!p)
}

export async function setInboxPrefs(src: string, prefs: InboxPrefs): Promise<InboxPrefs> {
  const c = getCurrentClients()
  if (!c?.did) throw new Error('Signed out.')
  const out = await call<{preferences?: InboxPrefs}>(c, tools.ozone.inbox.putNotificationPreferences, prefs, src)
  return out.preferences ?? prefs
}
