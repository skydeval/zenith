/*
 * The permissions Zenith signs in with, in one place: the app asks for them
 * (src/auth.ts) and the build writes them into the sign-in document the
 * site serves (vite.config.ts), so the two can never differ. It imports only
 * the scope list (itself import-free) by a relative path, so the build config
 * can load it.
 */
import {withUmbraeScopes} from '../../core/horizon/umbrae/scopes'

/* As the shared code asks (horizon/session/oauth-metadata.ts): chat and the account's email need their own permissions. */
export const BASE_SCOPE = 'atproto transition:generic transition:email transition:chat.bsky'

/** Everything a sign-in may ask for: with Umbrae's permissions in an Umbrae build. */
export function fullScope(umbrae: boolean): string {
  return umbrae ? withUmbraeScopes(BASE_SCOPE) : BASE_SCOPE
}
