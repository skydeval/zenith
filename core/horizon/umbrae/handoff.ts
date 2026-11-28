/*
 * Handing a group made outside the groups screen to prism at once (design
 * §5): the followers group, made on a first followers-only post or a first
 * approval. Connected at startup by `UmbraeHost`, which owns the session's
 * delegator, rather than imported, so the write path doesn't load the host.
 */

import {type Client} from '@atproto/lex'

type Handoff = (pdsClient: Client, space: string) => void

let handoff: Handoff | undefined

export function connectHandoff(next: Handoff | undefined) {
  handoff = next
}

/** Ask prism to sync `space` now. Nothing before `UmbraeHost` connects. */
export function handToPrism(pdsClient: Client, space: string) {
  handoff?.(pdsClient, space)
}
