/** An uploaded video's owner and file, from its playlist address (…/watch/<did>/<cid>/playlist.m3u8). */
export function uploadedVideoRef(playlist: string): {did: string; cid: string} | undefined {
  const m = /\/watch\/([^/]+)\/([^/]+)\/playlist\.m3u8/.exec(playlist)
  if (!m) return undefined
  const did = decodeURIComponent(m[1]!)
  const cid = decodeURIComponent(m[2]!)
  return /^did:[a-z]+:[A-Za-z0-9._:%-]+$/.test(did) && /^[a-z0-9]+$/i.test(cid) ? {did, cid} : undefined
}
