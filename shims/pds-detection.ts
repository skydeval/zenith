/*
 * `resolvePdsForIdentifier` from `#/state/queries/pds-detection`, without the
 * stock module's React and session imports. Same contract: `null` when the
 * identifier can't be resolved, `pdsUrl: null` when the DID document names
 * no PDS. Only DIDs reach it from the shared code, but handles work too.
 */
const TIMEOUT_MS = 8_000
const PLC = 'https://plc.directory'
const PUBLIC_APPVIEW = 'https://public.api.bsky.app'

type DidDoc = {service?: Array<{id: string; type: string; serviceEndpoint: unknown}>}

async function getJson<T>(url: string): Promise<T | undefined> {
  const res = await fetch(url, {signal: AbortSignal.timeout(TIMEOUT_MS)})
  if (!res.ok) return undefined
  return (await res.json()) as T
}

async function didDoc(did: string): Promise<DidDoc | undefined> {
  if (did.startsWith('did:plc:')) return getJson<DidDoc>(`${PLC}/${encodeURIComponent(did)}`)
  if (did.startsWith('did:web:')) {
    const host = decodeURIComponent(did.slice('did:web:'.length).split(':')[0]!)
    return getJson<DidDoc>(`https://${host}/.well-known/did.json`)
  }
  return undefined
}

function pdsEndpoint(doc: DidDoc): string | null {
  const svc = doc.service?.find((s) => s.id.endsWith('#atproto_pds') && s.type === 'AtprotoPersonalDataServer')
  return typeof svc?.serviceEndpoint === 'string' ? svc.serviceEndpoint : null
}

export async function resolvePdsForIdentifier(identifier: string): Promise<{did: string; pdsUrl: string | null} | null> {
  const norm = identifier.trim().replace(/^@/, '').toLowerCase()
  try {
    let did = norm
    if (!norm.startsWith('did:')) {
      const r = await getJson<{did: string}>(
        `${PUBLIC_APPVIEW}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(norm)}`,
      )
      if (!r?.did) return null
      did = r.did
    }
    const doc = await didDoc(did)
    if (!doc) return null
    return {did, pdsUrl: pdsEndpoint(doc)}
  } catch (err) {
    if (err instanceof TypeError) throw err
    return null
  }
}
