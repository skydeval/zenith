/*
 * The leak guard (Umbrae design §4): a public write that names a hidden post
 * anywhere (a quote, a link, the text, a URL wrapped around it) is refused
 * before it is sent. A hidden post's address must never reach a public
 * record, because naming it in public leaks that it exists.
 *
 * It sits on every lex client's agent (`createLexClient`), the one place all
 * PDS calls pass through, whatever the session type, so no stock write path
 * can miss it. It refuses; it never rewrites. Writes into a group
 * (`com.atproto.space.*`) aren't public and aren't checked: a hidden reply
 * names its hidden parent by design.
 *
 * Always on, whether Umbrae is or not: a pasted hidden-post link must be
 * stopped everywhere. It costs one JSON walk per public write.
 */

import {type Agent} from '@atproto/lex'

import {SPACE_METHOD_PREFIXES} from './protocol'
import {leaksHidden} from './rules/placement'
import {containsSpaceUri} from './rules/uri'

/** The public repo writes the guard checks. */
const PUBLIC_WRITE =
  /\/xrpc\/com\.atproto\.repo\.(createRecord|putRecord|applyWrites)(?:[?#]|$)/

/**
 * A public write refused because it would reveal a hidden post. Carries no
 * part of the record.
 */
export class UmbraeLeakError extends Error {
  constructor() {
    super('This would reveal a hidden post.')
    this.name = 'UmbraeLeakError'
  }
}

/**
 * Whether `e` is the guard's refusal, directly or as the cause of the error
 * the lex client wraps it in.
 */
export function isUmbraeLeakError(e: unknown): boolean {
  for (let depth = 0; e instanceof Error && depth < 5; depth++) {
    if (e instanceof UmbraeLeakError) return true
    e = e.cause
  }
  return false
}

const utf8 = new TextDecoder()

/**
 * The request body as text, when it is one the guard can read. A blob upload
 * or a stream is not a record and passes.
 */
function bodyText(body: unknown): string | undefined {
  if (typeof body === 'string') return body
  if (body instanceof Uint8Array) return utf8.decode(body)
  if (body instanceof ArrayBuffer) return utf8.decode(new Uint8Array(body))
  return undefined
}

/**
 * Throws `UmbraeLeakError` when `path` is a public repo write whose body
 * names a hidden post.
 */
export function guardPublicWrite(path: string, init?: RequestInit): void {
  if (!PUBLIC_WRITE.test(path)) return
  const text = bodyText(init?.body)
  if (text === undefined) return
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    /*
     * Not JSON: the PDS will refuse it anyway. Check the raw text, so a
     * malformed body can't carry a hidden address past the guard.
     */
    body = text
  }
  if (leaksHidden(body)) throw new UmbraeLeakError()
}

/**
 * The account's own server's group methods: the only requests that may name
 * a group in their URL (`getSpace?space=`, `listMembers`,
 * `getRecord`, `getDelegationToken`).
 */
function isGroupMethod(path: string): boolean {
  for (const prefix of SPACE_METHOD_PREFIXES) {
    const head = `/xrpc/${prefix}`
    if (path.startsWith(head)) {
      return /^[A-Za-z]+(?:[?#]|$)/.test(path.slice(head.length))
    }
  }
  return false
}

/**
 * Umbrae's own methods at a serving app (`tools.umbrae.private.*`,
 * `tools.umbrae.community.*`, Umbrae v0.8.1): sent to the account's own
 * PDS with `atproto-proxy` naming the app, they may carry space addresses
 * in the URL. Only the viewer's PDS and that app see the URL, and both
 * already decide the viewer's access to those records. They're never
 * logged here, nor put in a link.
 */
const UMBRAE_APP_METHODS = [
  'tools.umbrae.private.',
  'tools.umbrae.community.',
  // A hidden feed generator's skeleton (v0.10.5), at the service it names.
  'tools.umbrae.feed.',
  // Records of a space you're a member of, read through its serving app.
  'tools.umbrae.space.',
]

function isUmbraeAppCall(path: string, init?: RequestInit): boolean {
  if (!UMBRAE_APP_METHODS.some(m => path.startsWith(`/xrpc/${m}`))) {
    return false
  }
  const headers = new Headers(init?.headers)
  return !!headers.get('atproto-proxy')
}

/**
 * Throws `UmbraeLeakError` when `path` names a group or hidden post and
 * isn't one of the account's own server's group methods, or an Umbrae
 * method proxied to its serving app: no AppView, other proxy or service
 * ever gets one in a URL.
 */
export function guardUrl(path: string, init?: RequestInit): void {
  if (isGroupMethod(path)) return
  if (isUmbraeAppCall(path, init)) return
  let decoded = path
  try {
    decoded = decodeURIComponent(path)
  } catch {
    // Not URI-encoded as a whole: check it as it is.
  }
  if (containsSpaceUri(decoded) || containsSpaceUri(path)) {
    throw new UmbraeLeakError()
  }
}

const guarded = new WeakMap<object, Agent>()

/**
 * The same agent, with every public write checked first. Idempotent: an
 * agent is wrapped once.
 */
export function withLeakGuard(agent: Agent): Agent {
  const known = guarded.get(agent)
  if (known) return known
  const wrapped = new Proxy(agent, {
    get(target, prop) {
      if (prop === 'fetchHandler') {
        return (path: `/${string}`, init: RequestInit) => {
          guardUrl(path, init)
          guardPublicWrite(path, init)
          return target.fetchHandler(path, init)
        }
      }
      const value: unknown = Reflect.get(target, prop, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
  guarded.set(agent, wrapped)
  guarded.set(wrapped, wrapped)
  return wrapped
}
