import {describe, expect, it} from 'vitest'

import {pdsSupportsUmbrae} from '#/horizon/umbrae/support'

/* A fake server: each path's answer. */
const server = (answers: Record<string, {status: number; body: unknown}>) =>
  (async (url: string | URL) => {
    const path = new URL(String(url)).pathname
    const a = answers[path] ?? {status: 404, body: {error: 'NotFound'}}
    return {status: a.status, json: async () => a.body} as Response
  }) as typeof fetch

const authEverywhere = {status: 401, body: {error: 'AuthMissing'}}

describe('pdsSupportsUmbrae', () => {
  it('trusts a server whose health reports its spaces, though it asks for sign-in on every method', async () => {
    const fetchImpl = server({
      '/xrpc/com.atproto.server.describeServer': {status: 200, body: {did: 'did:web:a.test'}},
      '/xrpc/_health': {status: 200, body: {version: '0.4', spacesMigration: {total: 1}}},
      '/xrpc/com.atproto.space.getSpace': authEverywhere,
      '/xrpc/tools.umbrae.probe.noSuchMethod': authEverywhere,
    })
    expect(await pdsSupportsUmbrae('https://a.test', {fetchImpl, now: 1})).toBe(true)
  })

  it('says no for a server that asks for sign-in everywhere and reports nothing', async () => {
    const fetchImpl = server({
      '/xrpc/com.atproto.server.describeServer': {status: 200, body: {did: 'did:web:b.test'}},
      '/xrpc/_health': {status: 200, body: {version: '0.4'}},
      '/xrpc/com.atproto.space.getSpace': authEverywhere,
      '/xrpc/tools.umbrae.probe.noSuchMethod': authEverywhere,
    })
    expect(await pdsSupportsUmbrae('https://b.test', {fetchImpl, now: 1})).toBe(false)
  })
})
