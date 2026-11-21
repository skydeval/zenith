import {BrowserOAuthClient, type OAuthSession} from '@atproto/oauth-client-browser'

/**
 * `transition:generic` is what the home timeline, threads and profiles need.
 * Narrower scopes can come later.
 */
const SCOPE = 'atproto transition:generic'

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

/**
 * Restores a stored session, or finishes a sign-in when the page loads from
 * the OAuth redirect. Resolves to undefined when nobody is signed in.
 */
export async function initSession(): Promise<OAuthSession | undefined> {
  const c = await getClient()
  const result = await c.init()
  return result?.session
}

/** Sends the browser to the account's sign-in page. Does not return. */
export async function signIn(handle: string): Promise<never> {
  const c = await getClient()
  return c.signInRedirect(handle, {scope: SCOPE})
}

export async function signOut(session: OAuthSession) {
  await session.signOut()
}

export type {OAuthSession}
