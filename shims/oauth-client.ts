/*
 * `#/horizon/session/oauth-client` for the shared modules (system accounts,
 * Posting as): Zenith's own OAuth client, with its own client
 * document and session store, so an account added as a system account
 * signs in through the same client this page uses. Never a second client.
 */
import {type BrowserOAuthClient} from '@atproto/oauth-client-browser'

import {addOAuthSessionDeletedListener, isOAuthRefreshFailure, isOAuthRevocationCause, loadedOAuthClient} from '../src/auth'

export const OAUTH_AVAILABLE = true
export const OAUTH_HANDLE_RESOLVER = 'https://bsky.social'
export const PUBLIC_SESSION_DATABASE = '@atproto-oauth-client'
export const SIGNED_SESSION_DATABASE = '@atproto-oauth-client:horizon-signed'

/* Zenith picks its own document (loopback here, its hosted one elsewhere). */
export function getOAuthClientMode() {
  return location.hostname === '127.0.0.1' || location.hostname === '[::1]' ? 'loopback' : 'production'
}

export function getOAuthClient(): BrowserOAuthClient {
  return loadedOAuthClient()
}

export {addOAuthSessionDeletedListener, isOAuthRefreshFailure, isOAuthRevocationCause}
