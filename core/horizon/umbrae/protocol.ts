/*
 * The spaces protocol, in one place: every `com.atproto.space.*` and
 * `com.atproto.memberspace.*` method Horizon calls, its request and answer
 * shapes, the policy types, and the PDS's support marker. Written against
 * the reference PDS's spaces alpha (atproto `permissioned-data-alpha`).
 *
 * The protocol may still change. Everything else in Umbrae calls these functions, never a method
 * name, so a renamed method or a changed field is an edit here, not across
 * the app.
 */

import {type Client} from '@atproto/lex'

import {pdsProcedure, pdsQuery, pdsQueryBytes, UmbraePdsError} from './pds'

/** The method names. */
export const SPACE_METHODS = {
  getSpace: 'com.atproto.space.getSpace',
  listSpaces: 'com.atproto.space.listSpaces',
  createSpace: 'com.atproto.space.createSpace',
  updateSpace: 'com.atproto.space.updateSpace',
  deleteSpace: 'com.atproto.space.deleteSpace',
  getRecord: 'com.atproto.space.getRecord',
  getBlob: 'com.atproto.space.getBlob',
  listRecords: 'com.atproto.space.listRecords',
  createRecord: 'com.atproto.space.createRecord',
  putRecord: 'com.atproto.space.putRecord',
  deleteRecord: 'com.atproto.space.deleteRecord',
  applyWrites: 'com.atproto.space.applyWrites',
  getDelegationToken: 'com.atproto.space.getDelegationToken',
  putMembers: 'com.atproto.memberspace.putMembers',
  listMembers: 'com.atproto.memberspace.listMembers',
  removeMembers: 'com.atproto.memberspace.removeMembers',
} as const

/**
 * The method families the account's own group calls belong to (the leak
 * guard lets these name a group in a URL).
 */
export const SPACE_METHOD_PREFIXES = [
  'com.atproto.space.',
  'com.atproto.memberspace.',
] as const

/**
 * The policy types a space carries, kept in the Umbrae port
 * (`rules/space.ts`), which follows Umbrae's own releases.
 */
export {MEMBERSPACE_POLICY, PERSONALSPACE_POLICY} from './rules/space'

/**
 * The reference PDS's `describeServer` flag for spaces support. The alpha
 * calls it `spacesAlpha`; the beta may not.
 */
export const SPACES_SUPPORT_FLAG = 'spacesAlpha'

/** A record's place in a space. */
export type SpaceRecordRef = {
  space: string
  repo: string
  collection: string
  rkey: string
}

/** A member as the PDS lists and takes them. */
export type SpaceMember = {did: string; read?: boolean; write?: boolean}

export function getSpace(pds: Client, space: string) {
  return pdsQuery<{policy?: unknown}>(pds, SPACE_METHODS.getSpace, {space})
}

export function listSpaces(
  pds: Client,
  params: {
    spaceDid: string
    spaceType: string
    limit: number
    cursor?: string
  },
) {
  return pdsQuery<{spaces?: {space?: unknown}[]; cursor?: string}>(
    pds,
    SPACE_METHODS.listSpaces,
    {
      spaceDid: params.spaceDid,
      spaceType: params.spaceType,
      limit: String(params.limit),
      ...(params.cursor ? {cursor: params.cursor} : {}),
    },
  )
}

export function createSpace(
  pds: Client,
  params: {spaceType: string; skey: string; policy: unknown},
) {
  return pdsProcedure<unknown>(pds, SPACE_METHODS.createSpace, params)
}

/** Replace a space's policy (the same policy type keeps its members). */
export function updateSpace(
  pds: Client,
  params: {space: string; policy: unknown},
) {
  return pdsProcedure<unknown>(pds, SPACE_METHODS.updateSpace, params)
}

export function deleteSpace(pds: Client, space: string) {
  return pdsProcedure<unknown>(pds, SPACE_METHODS.deleteSpace, {space})
}

/** A blob referenced from a space, by the account's own session. */
export function getSpaceBlob(
  pds: Client,
  params: {space: string; repo: string; cid: string},
) {
  return pdsQueryBytes(pds, SPACE_METHODS.getBlob, params)
}

export function getSpaceRecord(pds: Client, ref: SpaceRecordRef) {
  return pdsQuery<{value?: Record<string, unknown>}>(
    pds,
    SPACE_METHODS.getRecord,
    ref,
  )
}

/**
 * One page of a collection in one repo of a space. The PDS answers
 * `{records: [{collection, rkey, cid, value?}], cursor?}` with no URI, so
 * each record's address is built here from the space, repo, collection and
 * rkey (`<space>/<repo>/<collection>/<rkey>`).
 */
export async function listSpaceRecords(
  pds: Client,
  params: {
    space: string
    repo: string
    collection: string
    limit: number
    cursor?: string
  },
): Promise<{
  records: {uri: string; cid?: string; value?: unknown}[]
  cursor?: string
}> {
  const answer = await pdsQuery<{
    records?: {
      collection?: unknown
      rkey?: unknown
      cid?: unknown
      value?: unknown
    }[]
    cursor?: unknown
  }>(pds, SPACE_METHODS.listRecords, {
    space: params.space,
    repo: params.repo,
    collection: params.collection,
    limit: String(params.limit),
    ...(params.cursor ? {cursor: params.cursor} : {}),
  })
  const records = (answer.records ?? []).flatMap(record => {
    if (typeof record.rkey !== 'string') return []
    const collection =
      typeof record.collection === 'string'
        ? record.collection
        : params.collection
    return [
      {
        uri: `${params.space}/${params.repo}/${collection}/${record.rkey}`,
        ...(typeof record.cid === 'string' ? {cid: record.cid} : {}),
        value: record.value,
      },
    ]
  })
  return {
    records,
    ...(typeof answer.cursor === 'string' ? {cursor: answer.cursor} : {}),
  }
}

/** One write in a space batch. */
export type SpaceWrite =
  | {
      $type:
        | 'com.atproto.space.applyWrites#create'
        | 'com.atproto.space.applyWrites#update'
      collection: string
      rkey: string
      value: unknown
    }
  | {
      $type: 'com.atproto.space.applyWrites#delete'
      collection: string
      rkey: string
    }

/** A space batch's create, update or delete, by collection and key. */
export function spaceWrite(
  op: 'create' | 'update',
  collection: string,
  rkey: string,
  value: unknown,
): SpaceWrite
export function spaceWrite(
  op: 'delete',
  collection: string,
  rkey: string,
): SpaceWrite
export function spaceWrite(
  op: 'create' | 'update' | 'delete',
  collection: string,
  rkey: string,
  value?: unknown,
): SpaceWrite {
  return op === 'delete'
    ? {$type: 'com.atproto.space.applyWrites#delete', collection, rkey}
    : {$type: `com.atproto.space.applyWrites#${op}`, collection, rkey, value}
}

/**
 * Several writes in one space, all or none. `validate: false` skips the
 * native schema check (records the PDS already took, moving in). A repeated
 * create fails the whole batch.
 */
export function applySpaceWrites(
  pds: Client,
  params: {
    space: string
    repo: string
    writes: SpaceWrite[]
    validate?: boolean
  },
) {
  return pdsProcedure<unknown>(pds, SPACE_METHODS.applyWrites, params)
}

export function createSpaceRecord(
  pds: Client,
  ref: SpaceRecordRef & {record: unknown},
) {
  return pdsProcedure<{cid?: string; uri?: string} | undefined>(
    pds,
    SPACE_METHODS.createRecord,
    ref,
  )
}

export function putSpaceRecord(
  pds: Client,
  ref: SpaceRecordRef & {record: unknown},
) {
  return pdsProcedure<{cid?: string; uri?: string} | undefined>(
    pds,
    SPACE_METHODS.putRecord,
    ref,
  )
}

export function deleteSpaceRecord(pds: Client, ref: SpaceRecordRef) {
  return pdsProcedure<unknown>(pds, SPACE_METHODS.deleteRecord, ref)
}

/**
 * A single-use delegation token for `space`, minted by the account's own PDS
 * for prism. It lasts 60 s and is a bearer secret: never stored, logged or
 * sent anywhere but prism.
 */
export async function getDelegationToken(
  pds: Client,
  space: string,
): Promise<string> {
  const {token} = await pdsQuery<{token?: unknown}>(
    pds,
    SPACE_METHODS.getDelegationToken,
    {space},
  )
  if (typeof token !== 'string' || !token) {
    throw new UmbraePdsError(200, 'NoToken')
  }
  return token
}

export function putSpaceMembers(
  pds: Client,
  space: string,
  members: SpaceMember[],
) {
  return pdsProcedure<unknown>(pds, SPACE_METHODS.putMembers, {
    space,
    members,
  })
}

export function listSpaceMembers(
  pds: Client,
  params: {space: string; limit: number; cursor?: string},
) {
  return pdsQuery<{members?: SpaceMember[]; cursor?: string}>(
    pds,
    SPACE_METHODS.listMembers,
    {
      space: params.space,
      limit: String(params.limit),
      ...(params.cursor ? {cursor: params.cursor} : {}),
    },
  )
}

export function removeSpaceMembers(pds: Client, space: string, dids: string[]) {
  return pdsProcedure<unknown>(pds, SPACE_METHODS.removeMembers, {space, dids})
}
