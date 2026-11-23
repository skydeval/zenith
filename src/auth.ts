import {BrowserOAuthClient, type OAuthSession} from '@atproto/oauth-client-browser'

/**
 * `transition:generic` is what the home timeline, threads and profiles need.
 * Narrower scopes can come later.
 */
/* As the shared code asks (horizon/session/oauth-metadata.ts): chat and the account's email need their own permissions. */
const SCOPE = 'atproto transition:generic transition:email transition:chat.bsky'
export const CHAT_SCOPE = 'transition:chat.bsky'

const HANDLE_RESOLVER = 'https://bsky.social'

function isLoopback() {
  return location.hostname === '127.0.0.1' || location.hostname === '[::1]'
}

/*
 * On 127.0.0.1 the library builds the client from the loopback client id, so
 * nothing needs hosting. On a real origin the client document is served from
 * /client-metadata.json beside the app.
 */
function clientId() {
  if (isLoopback()) {
    const params = new URLSearchParams({redirect_uri: `${location.origin}/`, scope: SCOPE})
    return `http://localhost?${params}`
  }
  return `${location.origin}/client-metadata.json`
}

let client: BrowserOAuthClient | undefined

async function getClient() {
  if (!client) {
    client = await BrowserOAuthClient.load({clientId: clientId(), handleResolver: HANDLE_RESOLVER})
  }
  return client
}

/*
 * Several accounts, as the shared account switcher: every signed-in
 * account's OAuth session stays in the browser's store, and this list
 * remembers which accounts there are and which one is open.
 */
export type KnownAccount = {did: string; handle?: string; avatar?: string}
const ACCOUNTS_KEY = 'horizon-solid:accounts'
const CURRENT_KEY = 'horizon-solid:current'

export function knownAccounts(): KnownAccount[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? '[]') as KnownAccount[]
    return Array.isArray(parsed) ? parsed.filter((a) => typeof a?.did === 'string') : []
  } catch {
    return []
  }
}

function saveAccounts(list: KnownAccount[]) {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list))
  } catch {
    /* Storage blocked: switching shows only the open account. */
  }
}

/** Remember an account (or update its handle and avatar). */
export function rememberAccount(a: KnownAccount) {
  const list = knownAccounts().filter((x) => x.did !== a.did)
  saveAccounts([a, ...list])
}

function setCurrent(did: string | undefined) {
  try {
    if (did) localStorage.setItem(CURRENT_KEY, did)
    else localStorage.removeItem(CURRENT_KEY)
  } catch {
    /* Storage blocked. */
  }
}

/**
 * Restores the open account's session, or finishes a sign-in when the page
 * loads from the OAuth redirect (that account becomes the open one).
 * Resolves to undefined when nobody is signed in.
 */
export async function initSession(): Promise<OAuthSession | undefined> {
  const c = await getClient()
  const result = await c.init()
  const fromRedirect = result && 'state' in result
  let session = result?.session
  let wanted: string | null = null
  try {
    wanted = localStorage.getItem(CURRENT_KEY)
  } catch {
    wanted = null
  }
  if (!fromRedirect && wanted && session?.sub !== wanted) {
    try {
      session = await c.restore(wanted)
    } catch {
      /* That account's session is gone; forget it and keep what init gave. */
      saveAccounts(knownAccounts().filter((a) => a.did !== wanted))
    }
  }
  if (session) {
    setCurrent(session.sub)
    if (!knownAccounts().some((a) => a.did === session!.sub)) rememberAccount({did: session.sub})
  }
  return session
}

/** Open another signed-in account: the page reloads as that account. */
export function switchAccount(did: string) {
  setCurrent(did)
  location.replace('/')
}

/** Sends the browser to the account's sign-in page. Does not return. */
export async function signIn(handle: string): Promise<never> {
  const c = await getClient()
  return c.signInRedirect(handle, {scope: SCOPE})
}

/**
 * Create an account on `server` (Bluesky's by default): its own sign-up page,
 * through OAuth's `prompt=create`, then back here signed in. Does not return.
 */
export async function signUp(server = 'https://bsky.social'): Promise<never> {
  const c = await getClient()
  return c.signInRedirect(server, {scope: SCOPE, prompt: 'create'})
}

/** Sign this account out; another signed-in account, if any, opens next. */
export async function signOut(session: OAuthSession) {
  const did = session.sub
  await session.signOut()
  const rest = knownAccounts().filter((a) => a.did !== did)
  saveAccounts(rest)
  setCurrent(rest[0]?.did)
}

export type {OAuthSession}
