/*
 * Moderating from Zenith Social as a member of a labeler's team: the
 * moderation service's four direct methods, `POST <service>/direct/xrpc/<nsid>`
 * on its own address, with the member's own service token (`aud` the
 * service's bare DID, `lxm` the method). No reports are needed: anything the
 * service's own action panel lets the member do there, gated by their role.
 *
 * - A labeler is always named by the id the permissions answer gives (a
 *   public labeler's DID, or a member labeler's id), never by a layer; the
 *   service decides which of its identities acts on a subject.
 * - An Umbrae post is sent as an umbraePostRef, anything else as a strongRef
 *   (a record) or a repoRef (an account).
 * - A 401 after the permissions read succeeded means the member's role lacks
 *   that action there, not that they must sign in again.
 */

import {type Client} from '@atproto/lex'
import {type NsidString} from '@atproto/syntax'

import {getServiceAuthToken} from '#/lib/media/video/upload.shared'
import {cairnUrl} from '#/horizon/cairn/primary-labeler'
import {cairnServiceDid} from '#/horizon/member-labelers/reports'
import {hiddenReportRef} from '#/horizon/umbrae/report'

export const MODERATE_METHODS = {
  permissions: 'tools.cairn.moderation.getDirectPermissions',
  labeler: 'tools.cairn.moderation.getDirectLabeler',
  subject: 'tools.cairn.moderation.getDirectSubject',
  emit: 'tools.cairn.moderation.emitDirectEvent',
} as const satisfies Record<string, NsidString>

/** A refused call: its status, error name and the service's message (the message says which permission was missing). */
export class ModerateError extends Error {
  constructor(
    readonly status: number,
    readonly error: string | undefined,
    readonly detail: string | undefined,
  ) {
    super(detail || error || `Moderation call failed (${status})`)
    this.name = 'ModerateError'
  }
  /** Not allowed: the member's role lacks this (after permissions were read). */
  get notAllowed() {
    return this.status === 401 || this.error === 'AuthenticationRequired'
  }
  get notAvailable() {
    return this.status === 400 && this.error === 'InvalidRequest' && /labeler not available/i.test(this.detail ?? '')
  }
  get busy() {
    return this.error === 'SubjectBusy' || this.error === 'LabelWriteFailed'
  }
}

async function call<T>(pdsClient: Client, lxm: NsidString, body: unknown): Promise<T> {
  const base = cairnUrl()
  const aud = cairnServiceDid(base)
  if (!base || !aud) throw new ModerateError(0, 'NotConfigured', undefined)
  const token = await getServiceAuthToken({client: pdsClient, aud, lxm})
  const response = await fetch(`${base}/direct/xrpc/${lxm}`, {
    method: 'POST',
    credentials: 'omit',
    headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'},
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    let error: string | undefined
    let detail: string | undefined
    try {
      const answer = (await response.json()) as {error?: unknown; message?: unknown}
      error = typeof answer.error === 'string' ? answer.error : undefined
      detail = typeof answer.message === 'string' ? answer.message : undefined
    } catch {
      /* No JSON body. */
    }
    throw new ModerateError(response.status, error, detail)
  }
  return (await response.json()) as T
}

/** An action the service's panel offers (tools.cairn.moderation.defs#directAction). */
export type DirectAction =
  | 'label'
  | 'comment'
  | 'escalate'
  | 'acknowledge'
  | 'tag'
  | 'resolve'
  | 'resolveAppeal'
  | 'takedown'
  | 'reverseTakedown'
  | 'mute'
  | 'unmute'
  | 'muteReporter'
  | 'unmuteReporter'
  | 'schedule'
  | 'flag'

export type TeamLabeler = {
  labeler: string
  did?: string
  member?: boolean
  name: string
  kind: 'moderation' | 'labels_only' | string
  umbrae: boolean
  layers: string[]
  permissions: string[]
  actions: DirectAction[]
}

export type TeamPermissions = {labelers: TeamLabeler[]; reveal?: boolean; umbraePosts?: boolean}

export function getTeamPermissions(pdsClient: Client): Promise<TeamPermissions> {
  return call<TeamPermissions>(pdsClient, MODERATE_METHODS.permissions, {})
}

export type LabelValueDef = {
  identifier: string
  severity: string
  blurs: string
  defaultSetting: string
  adultOnly: boolean
  locales: {lang: string; name: string; description: string}[]
}
export type Audience = {id: string; name: string; members?: string[]}
export type FlagTarget = {did: string; name: string; reasonTypes: string[]; canEscalate: boolean}

export type LabelerDetails = {
  labeler: string
  name: string
  kind: string
  umbrae: boolean
  layers: string[]
  labelValues: LabelValueDef[]
  systemLabelValues?: {identifier: string; name: string}[]
  audiences: Audience[]
  umbraeAudiences?: Audience[]
  reasons?: unknown
  reasonTypes?: string[]
  policies: string[]
  severityLevels: string[]
  flagTargets?: FlagTarget[]
  actions: DirectAction[]
}

export function getLabelerDetails(pdsClient: Client, labeler: string): Promise<LabelerDetails> {
  return call<LabelerDetails>(pdsClient, MODERATE_METHODS.labeler, {labeler})
}

export type Subject =
  | {$type: 'com.atproto.admin.defs#repoRef'; did: string}
  | {$type: 'com.atproto.repo.strongRef'; uri: string; cid: string}
  | {$type: 'tools.cairn.moderation.defs#umbraePostRef'; uri: string; cid?: string}

/** An account, or a post (an Umbrae post as an umbraePostRef, anything else as a strongRef). */
export function subjectOf(target: {did: string} | {uri: string; cid: string}): Subject {
  if ('did' in target) return {$type: 'com.atproto.admin.defs#repoRef', did: target.did}
  const umbrae = hiddenReportRef(target.uri, target.cid || undefined)
  if (umbrae) return {$type: 'tools.cairn.moderation.defs#umbraePostRef', uri: umbrae.uri, ...(umbrae.cid ? {cid: umbrae.cid} : {})}
  return {$type: 'com.atproto.repo.strongRef', uri: target.uri, cid: target.cid}
}

export type LabelView = {val: string; cts: string; exp?: string; audience?: string}
export type ReportView = {id: number; status: string; reasonType: string; reason?: string; comment?: string; reportedBy: string; reporterHandle?: string; createdAt: string}
export type EventView = {
  id: number
  action: string
  createdBy: string
  createdAt: string
  comment?: string
  createLabelVals?: string[]
  negateLabelVals?: string[]
  addedTags?: string[]
  removedTags?: string[]
  durationInHours?: number
}
export type SubjectStatus = {
  reviewState?: string
  takendown?: boolean
  muteUntil?: string
  muteReportingUntil?: string
  appealed?: boolean
  tags?: string[]
  suspendUntil?: string
}

export type SubjectDetails = {
  labeler: string
  layer: string
  labels: LabelView[]
  status?: SubjectStatus
  reports: ReportView[]
  openReportCount: number
  events: EventView[]
  actions: DirectAction[]
}

export function getSubjectDetails(pdsClient: Client, labeler: string, subject: Subject): Promise<SubjectDetails> {
  return call<SubjectDetails>(pdsClient, MODERATE_METHODS.subject, {labeler, subject})
}

const OZONE = 'tools.ozone.moderation.defs#'
/** A moderation event, as tools.ozone.moderation.emitEvent reads it (plus a scheduled takedown and a flag). */
export type ModEvent = {$type: string} & Record<string, unknown>

export const EVENT_TYPE: Record<Exclude<DirectAction, 'resolve' | 'schedule' | 'flag'>, string> = {
  label: `${OZONE}modEventLabel`,
  comment: `${OZONE}modEventComment`,
  escalate: `${OZONE}modEventEscalate`,
  acknowledge: `${OZONE}modEventAcknowledge`,
  tag: `${OZONE}modEventTag`,
  resolveAppeal: `${OZONE}modEventResolveAppeal`,
  takedown: `${OZONE}modEventTakedown`,
  reverseTakedown: `${OZONE}modEventReverseTakedown`,
  mute: `${OZONE}modEventMute`,
  unmute: `${OZONE}modEventUnmute`,
  muteReporter: `${OZONE}modEventMuteReporter`,
  unmuteReporter: `${OZONE}modEventUnmuteReporter`,
}
export const SCHEDULED_TAKEDOWN = 'tools.ozone.moderation.scheduleAction#takedown'
export const FLAG_EVENT = 'tools.cairn.moderation.defs#flagEvent'

export type EmitInput = {
  labeler: string
  subject: Subject
  event: ModEvent
  audience?: string
  reportAction?: {ids: number[]; note?: string}
  scheduling?: {executeAt: string} | {executeAfter: string; executeUntil?: string}
}

export type EmitResult = {eventId?: number; flagId?: number; createdAt?: string; steps?: string[]; succeeded?: string[]; failed?: unknown[]}

export function emitModEvent(pdsClient: Client, input: EmitInput): Promise<EmitResult> {
  return call<EmitResult>(pdsClient, MODERATE_METHODS.emit, input)
}

/** A reason token as words: `tools.ozone.report.defs#reasonMisleadingSpam` reads "Misleading spam". */
export function reasonName(token: string): string {
  const name = (token.split('#')[1] ?? token).replace(/^reason/, '')
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').trim()
  return words ? words.charAt(0).toUpperCase() + words.slice(1).toLowerCase() : token
}
