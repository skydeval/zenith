/*
 * Reports to member labelers, sent straight to the operator's cairn
 * (`/direct/xrpc/...` on its own address), never through the member's PDS
 * and never through prism.
 *
 * - The token is the member's own service token, from their PDS, with `aud`
 *   cairn's bare service DID and `lxm` the method. The method names say
 *   nothing about which labeler, and the labeler's id is in the body only.
 * - No cookies and no credentials mode.
 * - "labeler not available" (`400 InvalidRequest`) is final: the member isn't
 *   in the labeler's audience, or it's retired or gone. Only
 *   `503 MembershipUnavailable` is worth trying again.
 */

import {type Client} from '@atproto/lex'
import {type NsidString} from '@atproto/syntax'

import {getServiceAuthToken} from '#/lib/media/video/upload.shared'
import {networkAwareFetch} from '#/state/session/network'
import {cairnUrl} from '#/horizon/cairn/primary-labeler'

export const REPORT_METHODS = {
  create: 'tools.cairn.report.createDirectReport',
  list: 'tools.cairn.report.getMyDirectReports',
} as const satisfies Record<string, NsidString>

/**
 * A report subject: an account, a record by URI and CID, or a hidden post or
 * repost (only ever sent here, never through a PDS).
 */
export type DirectReportSubject =
  | {$type: 'com.atproto.admin.defs#repoRef'; did: string}
  | {$type: 'com.atproto.repo.strongRef'; uri: string; cid: string}
  | {
      $type: typeof UMBRAE_POST_REF | typeof OLD_UMBRAE_POST_REF
      uri: string
      cid?: string
    }

/** An Umbrae post or repost as a report subject, and the name the service used for it before. */
export const UMBRAE_POST_REF = 'tools.cairn.moderation.defs#umbraePostRef'
export const OLD_UMBRAE_POST_REF = 'tools.cairn.moderation.defs#hiddenPostRef'

export type DirectReportInput = {
  labeler: string
  subject: DirectReportSubject
  reasonType: string
  reason?: string
}

/** A report as the member's list shows it. */
export type DirectReportView = {
  id: number | string
  labeler: string
  reasonType: string
  subject: unknown
  /** `open` or `closed`. */
  state: string
  createdAt: string
  updatedAt?: string
}

/** Why a report couldn't be sent. Carries no part of the report. */
export class DirectReportError extends Error {
  constructor(
    readonly status: number,
    readonly error: string | undefined,
    /**
     * cairn's "only an Umbrae post is reported to this labeler directly"
     * (before it took kryphocron posts there too): send it through the PDS
     * instead.
     */
    readonly notTakenDirectly = false,
    /** cairn's "labeler not available": a labeler taking reports only from its community, or not one cairn serves. */
    readonly labelerNotAvailable = false,
  ) {
    super(`Report failed: ${status}${error ? ` ${error}` : ''}`)
    this.name = 'DirectReportError'
  }

  /** The labeler won't take this member's reports: don't retry. */
  get notAvailable(): boolean {
    return this.status === 400 && this.error === 'InvalidRequest'
  }

  /** cairn couldn't check membership just now: worth trying again. */
  get retryable(): boolean {
    return this.status === 503 || this.error === 'MembershipUnavailable'
  }
}

/** cairn's service DID, from its address (`did:web:<host>`). */
export function cairnServiceDid(
  base: string | undefined = cairnUrl(),
): string | undefined {
  if (!base) return undefined
  try {
    return `did:web:${new URL(base).host}`
  } catch {
    return undefined
  }
}

type Fetch = typeof fetch

async function call<T>(
  pdsClient: Client,
  lxm: NsidString,
  body: unknown,
  fetchImpl: Fetch,
): Promise<T> {
  const base = cairnUrl()
  const aud = cairnServiceDid(base)
  if (!base || !aud) throw new DirectReportError(0, 'NotConfigured')
  const token = await getServiceAuthToken({client: pdsClient, aud, lxm})
  const response = await fetchImpl(`${base}/direct/xrpc/${lxm}`, {
    method: 'POST',
    credentials: 'omit',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    let error: string | undefined
    let notTakenDirectly = false
    let labelerNotAvailable = false
    try {
      const answer: unknown = await response.json()
      if (answer && typeof answer === 'object' && 'error' in answer) {
        error = typeof answer.error === 'string' ? answer.error : undefined
        /* Only whether it's that one answer is kept, not the message. */
        const message = 'message' in answer && typeof answer.message === 'string' ? answer.message : ''
        notTakenDirectly = response.status === 400 && error === 'InvalidRequest' && message.startsWith('only an Umbrae')
        labelerNotAvailable = response.status === 400 && error === 'InvalidRequest' && message.toLowerCase().startsWith('labeler not available')
      }
    } catch {
      // No JSON body.
    }
    throw new DirectReportError(response.status, error, notTakenDirectly, labelerNotAvailable)
  }
  return (await response.json()) as T
}

/**
 * Send a report to a member labeler. An Umbrae post goes by its current
 * subject name; a service that only knows the older name refuses it, and
 * is sent that one instead, so reports work on either side of its update.
 */
export async function createDirectReport(
  pdsClient: Client,
  input: DirectReportInput,
  {fetchImpl = networkAwareFetch}: {fetchImpl?: Fetch} = {},
) {
  const umbrae = input.subject.$type === UMBRAE_POST_REF || input.subject.$type === OLD_UMBRAE_POST_REF
  if (!umbrae) return call<{id: number | string}>(pdsClient, REPORT_METHODS.create, input, fetchImpl)
  try {
    return await call<{id: number | string}>(pdsClient, REPORT_METHODS.create, {...input, subject: {...input.subject, $type: UMBRAE_POST_REF}}, fetchImpl)
  } catch (error) {
    if (!(error instanceof DirectReportError) || error.status !== 400) throw error
    return call<{id: number | string}>(pdsClient, REPORT_METHODS.create, {...input, subject: {...input.subject, $type: OLD_UMBRAE_POST_REF}}, fetchImpl)
  }
}

/** The member's own reports to member labelers, newest first. */
export function getMyDirectReports(
  pdsClient: Client,
  params: {cursor?: string; limit?: number} = {},
  {fetchImpl = networkAwareFetch}: {fetchImpl?: Fetch} = {},
) {
  return call<{reports: DirectReportView[]; cursor?: string}>(
    pdsClient,
    REPORT_METHODS.list,
    params,
    fetchImpl,
  )
}
