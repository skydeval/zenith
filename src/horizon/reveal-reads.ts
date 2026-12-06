/*
 * Reveal (Cairn-Mod): reads of a whole thread, a profile and an account's
 * posts as a signed-out reader would see them (no block between the reader
 * and the content), for holders of the moderation service's reveal role
 * only. A non-holder gets 403 NotPermitted.
 *
 * Each read is named by its role; the method and the service come from the
 * account's settings, sent through the account's own PDS.
 */

import {type Client} from '@atproto/lex'

import {pdsProcedure, UmbraePdsError} from '#/horizon/umbrae/pds'
import {settingsReady, spaceSettings} from '../state/space-settings'

export class RevealReadError extends Error {
  constructor(
    readonly status: number,
    readonly error: string | undefined,
    readonly detail: string | undefined,
  ) {
    super(detail || error || `Read failed (${status})`)
    this.name = 'RevealReadError'
  }
  get notPermitted() {
    return this.error === 'NotPermitted' || this.status === 403
  }
}

/* A read by its role in the account's settings: the method and service the settings name, through the account's own PDS. */
async function call<T>(pdsClient: Client, role: string, body: unknown): Promise<T> {
  const find = () => [spaceSettings('moderation'), spaceSettings('reveal')].find((s) => s?.calls[role])
  /* Right after sign-in nothing may be known yet: the first settings read is waited for. */
  let settings = find()
  if (!settings) {
    await settingsReady()
    settings = find()
  }
  if (!settings) throw new RevealReadError(403, 'NotPermitted', undefined)
  try {
    return await pdsProcedure<T>(pdsClient, settings.calls[role]!, body, {proxy: settings.service})
  } catch (e) {
    if (e instanceof UmbraePdsError) throw new RevealReadError(e.status, e.error, undefined)
    throw e
  }
}

/** A Thread Lens node: a post, or a gap where one couldn't be shown. */
export type RevealNode = {$type?: string; uri?: string; depth?: number; post?: unknown; gap?: string; [k: string]: unknown}

export function revealThread(pdsClient: Client, uri: string, depth = 6, parentHeight = 80) {
  return call<{anchor?: string; nodes: RevealNode[]; truncated?: boolean}>(pdsClient, 'thread', {uri, depth, parentHeight})
}

export function revealProfile(pdsClient: Client, actor: string) {
  return call<Record<string, unknown> & {did: string; handle: string}>(pdsClient, 'profile', {actor})
}

export function revealAuthorFeed(pdsClient: Client, actor: string, cursor?: string, filter = 'posts_and_author_threads') {
  return call<{feed: {post: unknown; reply?: unknown; reason?: unknown}[]; cursor?: string}>(pdsClient, 'authorFeed', {actor, limit: 30, filter, includePins: true, ...(cursor ? {cursor} : {})})
}

/** An account's kryphocron posts as the reader would see them without the block (audiences still apply). Items are kryphocron post views. */
export function revealPrivateAuthorFeed(pdsClient: Client, actor: string, cursor?: string, filter = 'posts_and_author_threads') {
  return call<{feed: unknown[]; cursor?: string}>(pdsClient, 'privateAuthorFeed', {actor, limit: 30, filter, ...(cursor ? {cursor} : {})})
}

/** Who follows an account, signed-out, nobody left out for a block. */
export function revealFollowers(pdsClient: Client, actor: string, cursor?: string) {
  return call<{followers: unknown[]; cursor?: string}>(pdsClient, 'followers', {actor, limit: 50, ...(cursor ? {cursor} : {})})
}

/** Who an account follows, signed-out, nobody left out for a block. */
export function revealFollows(pdsClient: Client, actor: string, cursor?: string) {
  return call<{follows: unknown[]; cursor?: string}>(pdsClient, 'follows', {actor, limit: 50, ...(cursor ? {cursor} : {})})
}
