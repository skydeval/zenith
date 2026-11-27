/*
 * A blob reference's CID as a string, from any form it arrives in: parsed
 * (`ref` a CID object), plain JSON as read straight from a PDS (`ref` is
 * `{$link}`), or the old untyped form (`{cid}`). `@atproto/lex`'s
 * getBlobCidString only reads the parsed form; on plain JSON it gives
 * "[object Object]".
 */
export function blobCidOf(blob: unknown): string | undefined {
  if (!blob || typeof blob !== 'object') return undefined
  const b = blob as {ref?: unknown; cid?: unknown}
  if (typeof b.cid === 'string') return b.cid || undefined
  const ref = b.ref
  if (!ref || typeof ref !== 'object') return undefined
  const link = (ref as {$link?: unknown}).$link
  if (typeof link === 'string') return link || undefined
  const s = String(ref)
  return s.startsWith('b') && !s.includes(' ') ? s : undefined
}
