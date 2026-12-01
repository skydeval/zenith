/*
 * The scope a sign-in asks for (Umbrae design §2.2). Umbrae's permissions
 * are added only when all of these hold:
 *
 * - this is an Umbrae build;
 * - the client document this build signs in with declares them (only an
 *   Umbrae build's preview document does; asking for a scope the document
 *   lacks is `invalid_scope`);
 * - the account's PDS supports Umbrae;
 * - its DID document publishes its spaces key.
 *
 * Otherwise the scope is exactly what `main` asks for.
 */

import {type DidDocument} from '@atproto/common-web'

import {getOAuthClient} from '#/horizon/session/oauth-client'
import {OAUTH_SCOPE} from '#/horizon/session/oauth-metadata'
import {hasUmbraeScopes, withUmbraeScopes} from './scopes'
import {docHasSpacesKey, pdsSupportsUmbrae, signInPdsUrl} from './support'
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
  let doc: DidDocument | undefined
  const pds = await signInPdsUrl(identifier, async id => {
    doc = (await client.identityResolver.resolve(id)).didDoc as DidDocument
    return doc
  })
  if (!pds || !(await supports(pds))) return OAUTH_SCOPE
  // Its server supports spaces, but not for this account until its spaces
  // key is published in its DID document.
  if (doc && !docHasSpacesKey(doc)) return OAUTH_SCOPE
  return withUmbraeScopes(OAUTH_SCOPE)
}
