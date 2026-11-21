import {Client} from '@atproto/lex'
import {LexAuthFactorError, PasswordSession} from '@atproto/lex-password-session'

/*
 * Some account operations need the account password: the PDS refuses them
 * over OAuth (the shared PasswordSessionGate lists email, handle, two-factor,
 * app passwords, deactivate and delete). the shared code converts its whole sign-in
 * to a password session. This client keeps its OAuth sign-in and opens a
 * password session only for the one operation, then logs it out, so the
 * password is used once and nothing about it is kept.
 */
export class NeedsTwoFactor extends Error {
  constructor() {
    super('Enter the sign-in code sent to your email.')
  }
}

export type PasswordAuth = {password: string; authFactorToken?: string}

export type OpenSession = {client: Client; close: () => Promise<void>}

/** Sign in with the password for a while (one dialog); `close` logs it out. */
export async function openPasswordSession(
  account: {did: string; pdsUrl?: string},
  auth: PasswordAuth,
  login: typeof PasswordSession.login = (o) => PasswordSession.login(o),
): Promise<OpenSession> {
  if (!account.pdsUrl) throw new Error('Your account’s server isn’t known yet. Try again in a moment.')
  if (!auth.password) throw new Error('Please enter your password.')
  let session: PasswordSession
  try {
    session = await login({
      service: account.pdsUrl,
      identifier: account.did,
      password: auth.password,
      authFactorToken: auth.authFactorToken?.trim() || undefined,
    })
  } catch (e) {
    if (e instanceof LexAuthFactorError) throw new NeedsTwoFactor()
    throw e
  }
  const close = async () => {
    /* The session was only for this; a failed logout just leaves it to expire. */
    if (!session.destroyed) await session.logout().catch(() => {})
  }
  if (session.did !== account.did) {
    await close()
    throw new Error('That password signed in to a different account.')
  }
  return {client: new Client(session), close}
}

/** One operation over a password session, logged out afterwards. */
export async function withPasswordSession<T>(
  account: {did: string; pdsUrl?: string},
  auth: PasswordAuth,
  run: (client: Client) => Promise<T>,
  login?: typeof PasswordSession.login,
): Promise<T> {
  const s = await openPasswordSession(account, auth, login)
  try {
    return await run(s.client)
  } finally {
    await s.close()
  }
}
