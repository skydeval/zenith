/*
 * Umbrae calls on the account's own PDS (`com.atproto.space.*`,
 * `com.atproto.memberspace.*`). Their lexicons aren't published, so these go
 * through the session's own fetch handler (`client.agent`), which carries
 * the session's auth and sends to the account's PDS, with no proxy. The leak
 * guard sits on that handler too, and passes these: writes into a group
 * aren't public.
 *
 * `proxy` (a `did#serviceId`) sends the call on through the PDS to that
 * service with service auth, as a community's managing app is called
 * (v0.7.0).
 */

import {type Client, lexStringify, type LexValue} from '@atproto/lex'

import {upgradeAddresses} from './upgrade-answers'

/**
 * A failed PDS call: the HTTP status and the XRPC error name. Carries no part
 * of the request.
 */
export class UmbraePdsError extends Error {
  constructor(
    readonly status: number,
    readonly error: string | undefined,
    /** For a 429: when the limit resets (epoch ms), from `ratelimit-reset`. */
    readonly resetAt?: number,
  ) {
    super(`PDS call failed: ${status}${error ? ` ${error}` : ''}`)
    this.name = 'UmbraePdsError'
  }
}

async function readError(response: Response): Promise<UmbraePdsError> {
  const reset = Number(response.headers.get('ratelimit-reset'))
  let error: string | undefined
  try {
    const body: unknown = await response.json()
    if (body && typeof body === 'object' && 'error' in body) {
      error = typeof body.error === 'string' ? body.error : undefined
    }
  } catch {
    // No JSON body.
  }
  return new UmbraePdsError(
    response.status,
    error,
    Number.isFinite(reset) && reset > 0 ? reset * 1000 : undefined,
  )
}

function headersFor(base: Record<string, string>, proxy?: string) {
  return proxy ? {...base, 'atproto-proxy': proxy} : base
}

/** Query params; an array is sent as the same name repeated. */
export type QueryParams = Record<string, string | string[]>

function queryString(params: QueryParams): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    for (const each of Array.isArray(value) ? value : [value]) {
      search.append(key, each)
    }
  }
  return search.toString()
}

/** A query on the account's PDS (or proxied through it). */
export async function pdsQuery<T>(
  pdsClient: Client,
  nsid: string,
  params: QueryParams,
  {proxy}: {proxy?: string} = {},
): Promise<T> {
  const query = queryString(params)
  const response = await pdsClient.agent.fetchHandler(
    `/xrpc/${nsid}${query ? `?${query}` : ''}`,
    {method: 'GET', headers: headersFor({accept: 'application/json'}, proxy)},
  )
  if (!response.ok) throw await readError(response)
  return upgradeAddresses((await response.json()) as T)
}

/**
 * A query whose answer is bytes (a blob), on the account's PDS or proxied
 * through it. The bytes are returned in memory only.
 */
export async function pdsQueryBytes(
  pdsClient: Client,
  nsid: string,
  params: QueryParams,
  {proxy}: {proxy?: string} = {},
): Promise<{bytes: ArrayBuffer; type: string}> {
  const query = queryString(params)
  const response = await pdsClient.agent.fetchHandler(
    `/xrpc/${nsid}${query ? `?${query}` : ''}`,
    {method: 'GET', headers: headersFor({accept: '*/*'}, proxy)},
  )
  if (!response.ok) throw await readError(response)
  return {
    bytes: await response.arrayBuffer(),
    type: response.headers.get('content-type') ?? 'application/octet-stream',
  }
}

/** A procedure on the account's PDS (or proxied through it). */
export async function pdsProcedure<T>(
  pdsClient: Client,
  nsid: string,
  body: unknown,
  {proxy}: {proxy?: string} = {},
): Promise<T> {
  const response = await pdsClient.agent.fetchHandler(`/xrpc/${nsid}`, {
    method: 'POST',
    headers: headersFor(
      {'content-type': 'application/json', accept: 'application/json'},
      proxy,
    ),
    // Lex JSON, so blob refs and CIDs travel as `{$link}` (a post's images).
    body: lexStringify(body as LexValue),
  })
  if (!response.ok) throw await readError(response)
  const text = await response.text()
  return upgradeAddresses((text ? JSON.parse(text) : undefined) as T)
}
