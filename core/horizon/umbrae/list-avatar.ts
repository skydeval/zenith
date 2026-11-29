/*
 * A hidden list's picture (Umbrae v0.10.0, 2ad3b0a): `tools.umbrae.list
 * #avatar`, png, jpeg or webp, at most 1 MB. Only the list's readers see
 * it, through the space it lives in: space `getBlob`, never the public
 * one, which refuses it. A list shared with a community is read through
 * the community's app instead, which serves its own shape.
 */

import {type Client} from '@atproto/lex'
import {t} from '@lingui/core/macro'

import {bytesMatchCid} from './blob-check'
import {getSpaceBlob} from './protocol'
import {toImageUrl} from './read'
import {SpaceRecordUri} from './rules/uri'

/** A list picture that can't be shown; carries a message. */
export class HiddenListAvatarError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HiddenListAvatarError'
  }
}

/**
 * The picture of the list at `listUri`, read from its space in its owner's
 * repo with your own session and checked against its CID, as a URL held in
 * memory. Undefined when the list has none. Throws on a mismatch.
 */
export async function getHiddenListAvatar(
  pds: Client,
  list: {uri: string; list: {avatar?: {cid: string}}},
): Promise<string | undefined> {
  const cid = list.list.avatar?.cid
  if (!cid) return undefined
  const uri = SpaceRecordUri.parse(list.uri)
  if (!uri.ok) {
    throw new HiddenListAvatarError(t`That picture can’t be shown.`)
  }
  const {bytes, type} = await getSpaceBlob(pds, {
    space: uri.value.space.toString(),
    repo: uri.value.author,
    cid,
  })
  if (!bytesMatchCid(bytes, cid)) {
    throw new HiddenListAvatarError(t`That picture didn’t match its address.`)
  }
  return toImageUrl(bytes, type)
}
