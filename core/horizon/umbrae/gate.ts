/*
 * Umbrae's runtime gate (Umbrae design §1). Umbrae shows, and its background
 * work runs, only when all of these hold for the signed-in account:
 *
 * 1. this is an Umbrae build (`EXPO_PUBLIC_UMBRAE=1`);
 * 2. prism lists `umbrae.read` (its Umbrae switch is on);
 * 3. prism's membership answer for the account is `member`: prism lists
 *    `umbrae.read` for everyone but answers a non-member's Umbrae calls
 *    with `NotEnrolled`;
 * 4. the account's session was granted Umbrae's permissions, read from the
 *    stored OAuth token, never from what was asked for. A password session
 *    never is.
 *
 * A grant found is kept in memory for the session, keyed by the session's
 * PDS client: a re-consent or a new sign-in makes a new client, so its grant
 * is read afresh. A read that finds none (often a session still restoring
 * after a page reload) is tried again shortly.
 */

import {useEffect, useState, useSyncExternalStore} from 'react'
import {type Client} from '@atproto/lex'

import {useCurrentClients} from '#/horizon/routing/current-clients'
import {servesFeature, subscribePrismFeatures} from '#/horizon/routing/features'
import {getMembership, getUmbraePermission, subscribeMembership} from '#/horizon/routing/membership'
import {getOAuthClient} from '#/horizon/session/oauth-client'
import {
  hasUmbraeAccountScopes,
  hasUmbraePrivateScopes,
  hasUmbraeScopes,
  sessionScope,
} from './scopes'
import {UMBRAE_BUILD} from './switch'

const grants = new WeakMap<Client, Promise<string | undefined>>()

/**
 * How soon a read that found no scope may be tried again. Right after a page
 * reload the stored session can fail to restore for a moment; keeping that
 * answer would hide every hidden post until the next sign-in.
 */
export const GRANT_RETRY_MS = 3000

/** How many times the gate reads again after finding no scope. */
const GRANT_RETRIES = 5

/**
 * The scope granted to the session behind `pdsClient`. A scope found is kept
 * for the session; finding none is forgotten after `GRANT_RETRY_MS`.
 */
function grantedScope(
  did: string,
  pdsClient: Client,
): Promise<string | undefined> {
  let grant = grants.get(pdsClient)
  if (!grant) {
    const read = getOAuthClient()
      .restore(did, false)
      .then(session => sessionScope(session))
      .catch(() => undefined)
    grant = read
    grants.set(pdsClient, read)
    void read.then(scope => {
      if (scope !== undefined) return
      setTimeout(() => {
        if (grants.get(pdsClient) === read) grants.delete(pdsClient)
      }, GRANT_RETRY_MS)
    })
  }
  return grant
}

/**
 * Whether the session behind `pdsClient` (account `did`) carries Umbrae's
 * permissions. Never refreshes the session, never throws.
 */
export function umbraeGranted(
  did: string,
  pdsClient: Client,
): Promise<boolean> {
  return grantedScope(did, pdsClient).then(hasUmbraeScopes)
}

/**
 * Whether it also carries v0.4.2's: followers-only profiles, hidden follows
 * and gates. A session granted before them has hidden posts without these
 * until the user agrees again.
 */
export function umbraeAccountsGranted(
  did: string,
  pdsClient: Client,
): Promise<boolean> {
  return grantedScope(did, pdsClient).then(hasUmbraeAccountScopes)
}

/**
 * Whether it also carries the Private account's permissions (v0.8.1, with
 * v0.9.1's approvals). An owner made private under 0.8.1 agrees again
 * before its followers move into approvals.
 */
export function umbraePrivateGranted(
  did: string,
  pdsClient: Client,
): Promise<boolean> {
  return grantedScope(did, pdsClient).then(hasUmbraePrivateScopes)
}

/*
 * Reading without the grant. Reads go straight to
 * prism with a service token the account's own PDS issues, which any PDS
 * does; the space permissions are only needed to write. With this on, a
 * reader whose PDS doesn't support spaces yet still reads the groups
 * they're in. Off by default: reads need the grant.
 */
let readWithoutGrant = false

/** Let reads go ahead without the grant (writes still need it). */
export function setUmbraeReadWithoutGrant(on: boolean) {
  readWithoutGrant = on
}

/**
 * Whether the session behind `pdsClient` may read Umbrae: with the grant,
 * or always while reading without it is on. Never throws.
 */
export function umbraeReadable(
  did: string,
  pdsClient: Client,
): Promise<boolean> {
  return readWithoutGrant
    ? Promise.resolve(true)
    : umbraeGranted(did, pdsClient)
}

/**
 * Whether prism serves Umbrae for `did`: it lists `umbrae.read` and the
 * account is a member (the last membership answer, kept on the device), or
 * prism said so outright in this run's answer (`permissions.umbrae`: a
 * member, or anyone signed in while its Umbrae open access is on). A `false`
 * there (a banned account) wins over membership.
 */
export function prismServesUmbrae(did: string | undefined): boolean {
  if (!UMBRAE_BUILD || !did) return false
  const permitted = getUmbraePermission(did)
  if (permitted !== undefined) return permitted
  return servesFeature('umbrae.read', did) && getMembership(did) === 'member'
}

function subscribeUmbraeServed(listener: () => void) {
  const offFeatures = subscribePrismFeatures(listener)
  const offMembership = subscribeMembership(listener)
  return () => {
    offFeatures()
    offMembership()
  }
}

function usePrismServesUmbrae(did: string | undefined): boolean {
  return useSyncExternalStore(subscribeUmbraeServed, () =>
    prismServesUmbrae(did),
  )
}

/**
 * The gate for the current account: `granted` is undefined while the grant is
 * being read.
 */
export function useUmbraeGate(): {
  did: string | undefined
  prism: boolean
  granted: boolean | undefined
  /** v0.4.2's permissions too; undefined while being read. */
  accounts: boolean | undefined
  available: boolean
} {
  const clients = useCurrentClients()
  const did = clients?.did
  const pdsClient = clients?.pdsClient
  const prism = usePrismServesUmbrae(did)
  const [granted, setGranted] = useState<{
    client: Client
    value: boolean
    accounts: boolean
  }>()
  useEffect(() => {
    if (!UMBRAE_BUILD || !did || !pdsClient) return
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const read = (retries: number) => {
      void grantedScope(did, pdsClient).then(scope => {
        if (!live) return
        setGranted({
          client: pdsClient,
          value: hasUmbraeScopes(scope),
          accounts: hasUmbraeAccountScopes(scope),
        })
        // No scope found: maybe the session hadn't restored yet; read again
        if (scope === undefined && retries > 0) {
          timer = setTimeout(() => read(retries - 1), GRANT_RETRY_MS + 100)
        }
      })
    }
    read(GRANT_RETRIES)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [did, pdsClient])
  const current = granted && granted.client === pdsClient ? granted : undefined
  return {
    did,
    prism,
    granted: current?.value,
    accounts: current?.accounts,
    available: UMBRAE_BUILD && prism && current?.value === true,
  }
}
