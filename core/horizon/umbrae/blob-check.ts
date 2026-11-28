/*
 * Checking a blob's bytes against the CID that names it: a reader of a
 * hidden profile's blob checks what it got (Umbrae v0.7.4).
 */

import {sha256} from 'js-sha256'
import {CID} from 'multiformats/cid'

/** The sha2-256 multihash code. */
const SHA2_256 = 0x12

/** Whether `bytes` hash to `cid` (a sha2-256 CID). Never throws. */
export function bytesMatchCid(bytes: ArrayBuffer, cid: string): boolean {
  try {
    const want = CID.parse(cid).multihash
    if (want.code !== SHA2_256) return false
    const got = new Uint8Array(sha256.arrayBuffer(bytes))
    return (
      got.length === want.digest.length &&
      got.every((b, i) => b === want.digest[i])
    )
  } catch {
    return false
  }
}
