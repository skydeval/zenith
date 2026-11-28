/*
 * The community ref and its space key (Umbrae v0.8.0,
 * `umbrae-lexicons/src/community.rs`, commit 8635cfc); tests in
 * `__tests__/community-test.ts`.
 *
 * A community is a membership kept by a managing app, named by `{app,
 * key}`: the app's `did#serviceId` and a key unique within it. It has no
 * account or repo. Each writer keeps their records for it in their own
 * `tools.umbrae.space` space, keyed `communitySkey(ref)`. Two refs are the
 * same community only when both parts are equal, byte for byte.
 *
 * Kept small, since the space rules use it too.
 */

import {sha256} from 'js-sha256'

import {isValidDid} from './uri'
import {Invalid} from './validate'

/** A community: `tools.umbrae.community.defs#communityRef`. */
export type CommunityRef = {
  /** The managing app's `did#serviceId`: the `atproto-proxy` target. */
  app: string
  /** `[a-z0-9][a-z0-9-]{0,62}`. */
  key: string
}

/**
 * A service ref: a DID, `#`, and a non-empty id of letters, digits, `_`,
 * `-`, `.` or `~`; at most 2048 bytes.
 */
export function isServiceRef(s: string): boolean {
  const i = s.indexOf('#')
  return (
    s.length <= 2048 &&
    i > 0 &&
    isValidDid(s.slice(0, i)) &&
    /^[A-Za-z0-9_.~-]+$/.test(s.slice(i + 1))
  )
}

/** A community's key within its app: 1 to 63 of `[a-z0-9-]`, not `-` first. */
export function isCommunityKey(s: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(s)
}

/** A community ref, checked. Throws `Invalid`. */
export function communityRef(app: string, key: string): CommunityRef {
  if (!isServiceRef(app)) {
    throw new Invalid('a community’s app must be a did#serviceId reference')
  }
  if (!isCommunityKey(key)) {
    throw new Invalid(
      'a community’s key is 1 to 63 lowercase letters, digits and hyphens',
    )
  }
  return {app, key}
}

/** A `communityRef` object from a record or an answer. Throws `Invalid`. */
export function readCommunityRef(v: unknown): CommunityRef {
  if (!v || typeof v !== 'object' || Array.isArray(v)) {
    throw new Invalid('a community ref must be an object')
  }
  const {app, key} = v as {app?: unknown; key?: unknown}
  if (typeof app !== 'string' || typeof key !== 'string') {
    throw new Invalid('a community ref needs app and key strings')
  }
  return communityRef(app, key)
}

/** Whether two refs name the same community: both parts byte-equal. */
export function sameCommunity(a: CommunityRef, b: CommunityRef): boolean {
  return a.app === b.app && a.key === b.key
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567'

/** RFC 4648 base32, lowercase, without padding. */
function base32lower(bytes: Uint8Array): string {
  let out = ''
  let buf = 0
  let bits = 0
  for (const b of bytes) {
    buf = ((buf << 8) | b) & 0xffff
    bits += 8
    while (bits >= 5) {
      out += ALPHABET[(buf >> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += ALPHABET[(buf << (5 - bits)) & 31]
  return out
}

/**
 * The key of every member's space for `community`: `c-` and the first 32
 * characters of base32lower-nopad(sha256("tools.umbrae.community\n" + app
 * + "\n" + key)). 34 characters, never TID-shaped.
 */
export function communitySkey(community: CommunityRef): string {
  const digest = new Uint8Array(
    sha256.arrayBuffer(
      `tools.umbrae.community\n${community.app}\n${community.key}`,
    ),
  )
  return `c-${base32lower(digest).slice(0, 32)}`
}

/**
 * Whether `skey` has a community space key's shape: `c-` and 32
 * characters of `[a-z2-7]`. Which community it is takes the ref.
 */
export function isCommunitySkey(skey: string): boolean {
  return /^c-[a-z2-7]{32}$/.test(skey)
}
