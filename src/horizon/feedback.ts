import {XrpcResponseError} from '@atproto/lex'

import {nearhorizon} from '#/horizon/lexicons'
import {HORIZON_PUSH_SERVICE} from '#/horizon/push/config'
import {getCurrentPdsClient} from '#/horizon/routing/current-clients'

/*
 * Feedback to Horizon's team, as the shared horizon/feedback/api: sent
 * through the account's PDS to Horizon's push service, so the service knows
 * who sent it. The technical details name this client and its build, so
 * reports from the new interface can be told apart.
 */
export type FeedbackKind = 'bug' | 'idea' | 'other'

declare const __ZENITH_BUILD__: string | undefined
const BUILD = typeof __ZENITH_BUILD__ === 'string' ? __ZENITH_BUILD__ : 'dev'

export function feedbackDetails(): Record<string, string> {
  return {version: `solid ${BUILD}`, platform: 'web', system: '', browser: navigator.userAgent.slice(0, 300)}
}

export class FeedbackError extends Error {
  constructor(readonly reason: 'signed-out' | 'rate-limited' | 'failed') {
    super(`feedback ${reason}`)
    this.name = 'FeedbackError'
  }
}

export async function sendFeedback(input: {kind: FeedbackKind; text: string; includeDetails: boolean}): Promise<void> {
  const client = getCurrentPdsClient()
  if (!client) throw new FeedbackError('signed-out')
  try {
    await client.call(
      nearhorizon.feedbackSubmit as never,
      {kind: input.kind, text: input.text.trim(), ...(input.includeDetails ? {details: feedbackDetails()} : {})} as never,
      {service: HORIZON_PUSH_SERVICE} as never,
    )
  } catch (error) {
    const limited = error instanceof XrpcResponseError && (error.status === 429 || (error as {error?: unknown}).error === 'RateLimitExceeded')
    throw new FeedbackError(limited ? 'rate-limited' : 'failed')
  }
}
