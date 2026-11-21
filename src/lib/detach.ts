/*
 * A post's embed with its quote swapped for the detached placeholder, as
 * the shared createMaybeDetachedQuoteEmbed does for a quote just detached.
 * Anything without a quote is returned as it is.
 */
type Embed = {$type?: string; record?: unknown; media?: unknown; [k: string]: unknown}

function detachedRecord(uri: string) {
  return {$type: 'app.bsky.embed.record#viewDetached', uri, detached: true}
}

export function withDetachedQuote<E>(embed: E): E {
  const e = embed as unknown as Embed | undefined
  if (!e) return embed
  if (e.$type === 'app.bsky.embed.record#view') {
    const uri = (e.record as {uri?: string} | undefined)?.uri
    return (uri ? {...e, record: detachedRecord(uri)} : e) as unknown as E
  }
  if (e.$type === 'app.bsky.embed.recordWithMedia#view') {
    const inner = e.record as {record?: {uri?: string}} | undefined
    const uri = inner?.record?.uri
    return (uri ? {...e, record: {...inner, record: detachedRecord(uri)}} : e) as unknown as E
  }
  return embed
}
