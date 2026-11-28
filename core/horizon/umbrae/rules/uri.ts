/*
 * Umbrae space addressing. Ported from Umbrae v0.5.0
 * (`umbrae-core/src/uri.rs`, commit 3e7eaae; proposal 0016 as merged
 * 2026-11-25); the Rust is the source of truth and its tests are ported
 * case for case in `__tests__/uri-test.ts`.
 *
 *   Space:  at:space/{spaceDid}/{spaceType}/{skey}
 *   Record: at:space/{spaceDid}/{spaceType}/{skey}/{authorDid}/{collection}/{rkey}
 *
 * Every string form is produced and parsed here and nowhere else. Parsing
 * is strict, as in the reference implementation: the prefix is exactly
 * `at:space/`, lowercase; only the 3- and 6-segment forms; no query, no
 * fragment, no trailing slash, no empty segment; the authority and the
 * author are DIDs, never handles.
 *
 * The old `at://{spaceDid}/space/...` form is not a space URI any more:
 * `parse` refuses it with `LegacyForm`. Records written before the change
 * can be read with `parseLegacy` and rewritten with `upgradeLegacy`. The
 * leak guards (`isSpaceUri`, `containsSpaceUri`) still treat the old form
 * as a space URI, because it still names hidden data.
 */

/** The fixed prefix of every space URI. */
export const SPACE_URI_PREFIX = 'at:space/'
const SCHEME_MARKER = 'at:space'
const LEGACY_PREFIX = 'at://'
const LEGACY_MARKER = 'space'

/**
 * Why a string isn't a valid space URI or component.
 */
export type UriError =
  | 'NotSpaceUri'
  | 'LegacyForm'
  | 'BadShape'
  | 'QueryOrFragment'
  | 'InvalidAuthority'
  | 'InvalidSpaceType'
  | 'InvalidSkey'
  | 'InvalidAuthor'
  | 'InvalidCollection'
  | 'InvalidRkey'

export type Result<T, E> = {ok: true; value: T} | {ok: false; error: E}

const ok = <T>(value: T): {ok: true; value: T} => ({ok: true, value})
const err = <E>(error: E): {ok: false; error: E} => ({ok: false, error})

/**
 * A reference to a space: `(authority, type, skey)`. Its string form is the
 * lexicon `space-ref` format.
 */
export class SpaceRef {
  private constructor(
    readonly authority: string,
    readonly spaceType: string,
    readonly skey: string,
  ) {}

  /** Build from validated components. */
  static create(
    authority: string,
    spaceType: string,
    skey: string,
  ): Result<SpaceRef, UriError> {
    if (!isValidDid(authority)) return err('InvalidAuthority')
    if (!isValidNsid(spaceType)) return err('InvalidSpaceType')
    if (!isValidRecordKey(skey)) return err('InvalidSkey')
    return ok(new SpaceRef(authority, spaceType, skey))
  }

  /** Parse the three-part `at:space/` form only. A record URI is not a space ref. */
  static parse(input: string): Result<SpaceRef, UriError> {
    const parsed = parseSegments(input)
    if (!parsed.ok) return parsed
    return parsed.value instanceof SpaceRef ? ok(parsed.value) : err('BadShape')
  }

  /** Parse the old `at://{did}/space/{type}/{skey}` form only, for reading records written before the change. */
  static parseLegacy(input: string): Result<SpaceRef, UriError> {
    const parsed = parseLegacySegments(input)
    if (!parsed.ok) return parsed
    return parsed.value instanceof SpaceRef ? ok(parsed.value) : err('BadShape')
  }

  /** The URI of a record in this space. */
  record(
    author: string,
    collection: string,
    rkey: string,
  ): Result<SpaceRecordUri, UriError> {
    return SpaceRecordUri.create(this, author, collection, rkey)
  }

  equals(other: SpaceRef): boolean {
    return (
      this.authority === other.authority &&
      this.spaceType === other.spaceType &&
      this.skey === other.skey
    )
  }

  toString(): string {
    return `${SPACE_URI_PREFIX}${this.authority}/${this.spaceType}/${this.skey}`
  }
}

/**
 * A record within a space.
 */
export class SpaceRecordUri {
  private constructor(
    readonly space: SpaceRef,
    readonly author: string,
    readonly collection: string,
    readonly rkey: string,
  ) {}

  /** Build from a space and validated record components. */
  static create(
    space: SpaceRef,
    author: string,
    collection: string,
    rkey: string,
  ): Result<SpaceRecordUri, UriError> {
    if (!isValidDid(author)) return err('InvalidAuthor')
    if (!isValidNsid(collection)) return err('InvalidCollection')
    if (!isValidRecordKey(rkey)) return err('InvalidRkey')
    return ok(new SpaceRecordUri(space, author, collection, rkey))
  }

  /** Parse the six-part `at:space/` record form only. */
  static parse(input: string): Result<SpaceRecordUri, UriError> {
    const parsed = parseSegments(input)
    if (!parsed.ok) return parsed
    return parsed.value instanceof SpaceRecordUri
      ? ok(parsed.value)
      : err('BadShape')
  }

  /** Parse the old `at://{did}/space/...` record form only, for reading records written before the change. */
  static parseLegacy(input: string): Result<SpaceRecordUri, UriError> {
    const parsed = parseLegacySegments(input)
    if (!parsed.ok) return parsed
    return parsed.value instanceof SpaceRecordUri
      ? ok(parsed.value)
      : err('BadShape')
  }

  equals(other: SpaceRecordUri): boolean {
    return (
      this.space.equals(other.space) &&
      this.author === other.author &&
      this.collection === other.collection &&
      this.rkey === other.rkey
    )
  }

  toString(): string {
    return `${this.space.toString()}/${this.author}/${this.collection}/${this.rkey}`
  }
}

/**
 * The new form of an old-form space or space-record URI, or undefined if
 * `input` isn't a valid old-form one. A new-form URI isn't changed
 * (undefined).
 */
export function upgradeLegacy(input: string): string | undefined {
  const parsed = parseLegacySegments(input)
  return parsed.ok ? parsed.value.toString() : undefined
}

/**
 * True if `input` is in the space-URI family: it starts with `at:space`
 * (any case), or it's the old `at://{authority}/space...` form. Says
 * nothing about validity. Errs towards yes, so a hidden reference is never
 * taken for a public one.
 */
export function isSpaceUri(input: string): boolean {
  // Horizon: callers pass what they were handed; anything else isn't one.
  if (typeof input !== 'string') return false
  const isNew =
    input.slice(0, SCHEME_MARKER.length).toLowerCase() === SCHEME_MARKER &&
    markerEnds(input.slice(SCHEME_MARKER.length))
  return isNew || isLegacySpaceUri(input)
}

/** True if `input` has the old `at://{authority}/space` shape. */
export function isLegacySpaceUri(input: string): boolean {
  if (typeof input !== 'string' || !input.startsWith(LEGACY_PREFIX)) return false
  const rest = input.slice(LEGACY_PREFIX.length)
  const slash = rest.indexOf('/')
  if (slash < 0) return false
  const path = rest.slice(slash + 1)
  return path === LEGACY_MARKER || path.startsWith(`${LEGACY_MARKER}/`)
}

const NSID_CHAR = /[A-Za-z0-9_-]/
const WHITESPACE = /\s/

/**
 * True if a space URI, in either form, appears anywhere in `text`: as the
 * whole string, or inside prose or another URL. Errs towards yes: anything
 * that could be a space URI, cut off by punctuation, a quote or
 * whitespace, counts.
 */
export function containsSpaceUri(text: string): boolean {
  // ASCII lowercasing keeps offsets.
  const lower = text.replace(/[A-Z]/g, c => c.toLowerCase())
  let from = 0
  for (;;) {
    const i = lower.indexOf(SCHEME_MARKER, from)
    if (i < 0) break
    from = i + 1
    if (markerEnds(lower.slice(i + SCHEME_MARKER.length))) return true
  }
  return containsLegacy(text)
}

function containsLegacy(text: string): boolean {
  let from = 0
  for (;;) {
    const i = text.indexOf(LEGACY_PREFIX, from)
    if (i < 0) return false
    from = i + 1
    const rest = text.slice(i + LEGACY_PREFIX.length)
    const slash = rest.indexOf('/')
    if (slash < 0) continue
    // The authority is one unbroken word; a later `/space` in prose isn't
    // part of this URI.
    if (WHITESPACE.test(rest.slice(0, slash))) continue
    const path = rest.slice(slash + 1)
    if (!path.startsWith(LEGACY_MARKER)) continue
    if (markerEnds(path.slice(LEGACY_MARKER.length))) return true
  }
}

/**
 * Whether what follows a `space` marker ends it as a whole word, rather
 * than continuing it into a longer name such as `spaces.example.x` or
 * `space.example.x`.
 */
function markerEnds(after: string): boolean {
  if (after.length === 0) return true
  const first = after[0]
  if (NSID_CHAR.test(first)) return false
  if (first === '.') return !(after.length > 1 && NSID_CHAR.test(after[1]))
  return true
}

type Parsed = Result<SpaceRef | SpaceRecordUri, UriError>

function checkChars(input: string): UriError | undefined {
  if (input.includes('?') || input.includes('#')) return 'QueryOrFragment'
  // Whitespace or anything outside ASCII.
  if (/[\s\u0080-\uffff]/.test(input)) return 'BadShape'
  return undefined
}

function build(segs: string[]): Parsed {
  if (segs.some(s => s.length === 0)) return err('BadShape')
  if (segs.length === 3) return SpaceRef.create(segs[0], segs[1], segs[2])
  if (segs.length === 6) {
    const space = SpaceRef.create(segs[0], segs[1], segs[2])
    if (!space.ok) return space
    return SpaceRecordUri.create(space.value, segs[3], segs[4], segs[5])
  }
  return err('BadShape')
}

function parseSegments(input: string): Parsed {
  if (typeof input !== 'string' || !input.startsWith(SPACE_URI_PREFIX)) {
    return err(isLegacySpaceUri(input) ? 'LegacyForm' : 'NotSpaceUri')
  }
  const bad = checkChars(input)
  if (bad) return err(bad)
  return build(input.slice(SPACE_URI_PREFIX.length).split('/'))
}

function parseLegacySegments(input: string): Parsed {
  if (!isLegacySpaceUri(input)) return err('NotSpaceUri')
  const bad = checkChars(input)
  if (bad) return err(bad)
  const segs = input.slice(LEGACY_PREFIX.length).split('/')
  // segs[1] is the `space` marker, checked by isLegacySpaceUri.
  return build([segs[0], ...segs.slice(2)])
}

/**
 * atproto DID syntax: `did:{method}:{id}`, at most 2048 characters.
 */
export function isValidDid(s: string): boolean {
  if (s.length > 2048 || !s.startsWith('did:')) return false
  const rest = s.slice(4)
  const colon = rest.indexOf(':')
  if (colon < 0) return false
  const method = rest.slice(0, colon)
  const id = rest.slice(colon + 1)
  if (!/^[a-z]+$/.test(method)) return false
  if (!/^[A-Za-z0-9._:%-]+$/.test(id)) return false
  return !id.endsWith(':') && !id.endsWith('%')
}

/**
 * atproto NSID syntax: a reversed domain authority plus a name segment.
 */
export function isValidNsid(s: string): boolean {
  if (s.length > 317 || !/^[\x00-\x7f]*$/.test(s)) return false
  const segs = s.split('.')
  if (segs.length < 3) return false
  const name = segs[segs.length - 1]
  const domain = segs.slice(0, -1)
  for (let i = 0; i < domain.length; i++) {
    const seg = domain[i]
    if (seg.length === 0 || seg.length > 63) return false
    if (!/^[A-Za-z0-9-]+$/.test(seg)) return false
    if (seg.startsWith('-') || seg.endsWith('-')) return false
    if (i === 0 && /^[0-9]/.test(seg)) return false
  }
  return (
    name.length > 0 && name.length <= 63 && /^[A-Za-z][A-Za-z0-9]*$/.test(name)
  )
}

/**
 * atproto record-key syntax, which group keys share: 1-512 characters of
 * `A-Za-z0-9 . - _ : ~`, and not `.` or `..`.
 */
export function isValidRecordKey(s: string): boolean {
  if (s.length === 0 || s.length > 512 || s === '.' || s === '..') return false
  return /^[A-Za-z0-9._:~-]+$/.test(s)
}

/**
 * atproto TID syntax: 13 characters of sortable base32
 * (`234567abcdefghijklmnopqrstuvwxyz`), the first limited to `234567a-j` so
 * the top bit is zero.
 */
export function isValidTid(s: string): boolean {
  return /^[2-7a-j][2-7a-z]{12}$/.test(s)
}
