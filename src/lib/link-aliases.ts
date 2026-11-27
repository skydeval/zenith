/* Reading the shared link shapes (screens/LinkAliases.tsx). */

/** A starter pack's account and key from its web link (…/starter-pack/<name>/<rkey>) or at:// address. */
export function starterPackOf(url: string | undefined): {name: string; rkey: string} | undefined {
  if (!url) return undefined
  const at = /^at:\/\/([^/]+)\/app\.bsky\.graph\.starterpack\/([^/?#]+)$/.exec(url)
  const web = at ? undefined : /\/(?:starter-pack|start)\/([^/?#]+)\/([^/?#]+)/.exec(url)
  const m = at ?? web
  return m ? {name: decodeURIComponent(m[1]!), rkey: decodeURIComponent(m[2]!)} : undefined
}
