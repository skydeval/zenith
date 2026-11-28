/*
 * The scope a sign-in asks for (Umbrae design §2.2). Umbrae's permissions
 * are added only when all of these hold:
 *
 * - this is an Umbrae build;
 * - the client document this build signs in with declares them (only an
 *   Umbrae build's preview document does; asking for a scope the document
 *   lacks is `invalid_scope`);
 * - the account's PDS supports Umbrae.
 *
 * Otherwise the scope is exactly what `main` asks for.
 */

import {type DidDocument} from '@atproto/common-web'

import {getOAuthClient} from '#/horizon/session/oauth-client'
import {OAUTH_SCOPE} from '#/horizon/session/oauth-metadata'
import {hasUmbraeScopes, withUmbraeScopes} from './scopes'
import {pdsSupportsUmbrae, signInPdsUrl} from './support'
import {UMBRAE_BUILD} from './switch'

type SignInClient = {
  clientMetadata: {scope?: string}
  identityResolver: {resolve(identifier: string): Promise<{didDoc: unknown}>}
}

/**
 * The scope to request for `identifier`. Never throws: anything uncertain
 * asks for the plain scope.
 */
export async function signInScope(
  identifier: string,
  {
    umbraeBuild = UMBRAE_BUILD,
    client = getOAuthClient(),
    supports = pdsSupportsUmbrae,
  }: {
    umbraeBuild?: boolean
    client?: SignInClient
    supports?: (pdsUrl: string) => Promise<boolean>
  } = {},
): Promise<string> {
  if (!umbraeBuild) return OAUTH_SCOPE
  if (!hasUmbraeScopes(client.clientMetadata.scope)) return OAUTH_SCOPE
  const pds = await signInPdsUrl(
    identifier,
    async id =>
      (await client.identityResolver.resolve(id)).didDoc as DidDocument,
  )
  if (!pds || !(await supports(pds))) return OAUTH_SCOPE
  return withUmbraeScopes(OAUTH_SCOPE)
}
