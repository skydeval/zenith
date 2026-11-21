import {describe, expect, it} from 'vitest'

import {openPasswordSession, withPasswordSession} from './password-session'

function fakeLogin(did: string) {
  const state = {logins: [] as unknown[], loggedOut: 0}
  const login = (async (o: unknown) => {
    state.logins.push(o)
    return {
      did,
      destroyed: false,
      fetchHandler: async () => new Response('{}'),
      logout: async () => {
        state.loggedOut++
      },
    }
  }) as never
  return {state, login}
}

const account = {did: 'did:plc:me', pdsUrl: 'https://pds.test'}

describe('password sessions for account operations', () => {
  it('signs in to the account’s own server and logs out after the operation', async () => {
    const {state, login} = fakeLogin('did:plc:me')
    const out = await withPasswordSession(account, {password: 'pw', authFactorToken: ' 123 '}, async () => 'done', login)
    expect(out).toBe('done')
    expect(state.logins[0]).toMatchObject({service: 'https://pds.test', identifier: 'did:plc:me', password: 'pw', authFactorToken: '123'})
    expect(state.loggedOut).toBe(1)
  })

  it('logs out even when the operation fails', async () => {
    const {state, login} = fakeLogin('did:plc:me')
    await expect(
      withPasswordSession(account, {password: 'pw'}, async () => {
        throw new Error('refused')
      }, login),
    ).rejects.toThrow('refused')
    expect(state.loggedOut).toBe(1)
  })

  it('refuses a password for another account, and asks for one first', async () => {
    const {state, login} = fakeLogin('did:plc:other')
    await expect(openPasswordSession(account, {password: 'pw'}, login)).rejects.toThrow('different account')
    expect(state.loggedOut).toBe(1)
    await expect(openPasswordSession(account, {password: ''}, login)).rejects.toThrow('password')
  })
})
