import {cairnUrl} from '#/horizon/cairn/primary-labeler'

/*
 * Whether a labeler is one cairn runs, so Zenith may send it reports straight
 * to cairn (up to 20,000 bytes of details) instead of through the reporter's
 * PDS (2,000). Only those: a report meant for any other labeler never goes
 * near cairn.
 *
 * The test is the labeler's own DID document: its `#atproto_labeler` service
 * lives at cairn's address. Answers are kept for the session; a failure to
 * read the document is a no (the standard route still works).
 */

const answers = new Map<string, Promise<boolean>>()

/** Where a DID's document is read: plc.directory, or a did:web's own host. */
function didDocUrl(did: string): string | undefined {
  if (did.startsWith('did:plc:')) return `https://plc.directory/${did}`
  if (did.startsWith('did:web:')) {
    const host = decodeURIComponent(did.slice('did:web:'.length))
    /* A did:web with a path isn't a labeler's form. */
    return host.includes(':') && !/^[^:]+:\d+$/.test(host) ? undefined : `https://${host}/.well-known/did.json`
  }
  return undefined
}

/** The origin of the `#atproto_labeler` service in a DID document, if it has one. */
export function labelerServiceOrigin(doc: unknown): string | undefined {
  const services = doc && typeof doc === 'object' ? (doc as {service?: unknown}).service : undefined
  if (!Array.isArray(services)) return undefined
  for (const s of services) {
    const id = s && typeof s === 'object' ? (s as {id?: unknown}).id : undefined
    const endpoint = s && typeof s === 'object' ? (s as {serviceEndpoint?: unknown}).serviceEndpoint : undefined
    if (typeof id === 'string' && id.endsWith('#atproto_labeler') && typeof endpoint === 'string') {
      try {
        return new URL(endpoint).origin
      } catch {
        return undefined
      }
    }
  }
  return undefined
}

/*
 * cairn's own list of the public moderation labelers it hosts
 * (`tools.cairn.instance.listLabelers`), kept for ten minutes. Undefined
 * while cairn doesn't answer it; then only the DID-document test applies,
 * which recognises cairn's primary (the others have hosts of their own).
 */
const LIST_TTL_MS = 10 * 60 * 1000
let list: {cairn: string; at: number; dids: Promise<Set<string> | undefined>} | undefined

export function hostedLabelers(cairn: string, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<Set<string> | undefined> {
  if (list && list.cairn === cairn && now - list.at < LIST_TTL_MS) return list.dids
  const dids = fetchImpl(`${cairn}/xrpc/tools.cairn.instance.listLabelers`)
    .then(async (res) => {
      if (!res.ok) return undefined
      const body = (await res.json()) as {labelers?: unknown}
      if (!Array.isArray(body.labelers)) return undefined
      return new Set(
        body.labelers
          .filter((l): l is {did: string; kind: string} => !!l && typeof l === 'object' && typeof (l as {did?: unknown}).did === 'string' && (l as {kind?: unknown}).kind === 'moderation')
          .map((l) => l.did),
      )
    })
    .catch(() => undefined)
  list = {cairn, at: now, dids}
  return dids
}

/** Whether cairn runs the labeler `did`: in cairn's list when it has one, else by its DID document. Never throws. */
export async function runsOnCairn(did: string, {fetchImpl = fetch, cairn = cairnUrl()}: {fetchImpl?: typeof fetch; cairn?: string} = {}): Promise<boolean> {
  if (!cairn) return false
  const hosted = await hostedLabelers(cairn, fetchImpl)
  if (hosted) return hosted.has(did)
  return byDocument(did, cairn, fetchImpl)
}

/** For tests. */
export function resetCairnDirectForTests() {
  list = undefined
  answers.clear()
}

function byDocument(did: string, cairn: string, fetchImpl: typeof fetch): Promise<boolean> {
  const key = `${cairn} ${did}`
  let answer = answers.get(key)
  if (!answer) {
    const url = didDocUrl(did)
    answer = url
      ? fetchImpl(url)
          .then(async (res) => res.ok && labelerServiceOrigin(await res.json()) === cairn)
          .catch(() => false)
      : Promise.resolve(false)
    answers.set(key, answer)
    /* A failed read isn't kept, so the next report asks again. */
    void answer.then((yes) => {
      if (!yes) answers.delete(key)
    })
  }
  return answer
}
