import {createContext, useContext} from 'solid-js'

import {findShownHiddenPost} from '#/horizon/umbrae/facts'

/*
 * Inside a column that opens posts beside itself (Notifications, a post's
 * thread), opening a post calls this in place of going to its address.
 */
export const PostOpener = createContext<((uri: string) => void) | undefined>()

export const usePostOpener = () => useContext(PostOpener)

const POST_HREF = /^\/profile\/([^/]+)\/(post|ppost|hpost)\/([^/?#]+)$/

/** The post a link inside the app points to (`/profile/<did>/post/<rkey>`), if it's one. */
export function postUriFromHref(href: string, collection: (kryphocron: boolean) => string): string | undefined {
  let path: string
  try {
    const u = new URL(href, location.origin)
    if (u.origin !== location.origin) return undefined
    path = u.pathname
  } catch {
    return undefined
  }
  const m = POST_HREF.exec(path)
  if (!m) return undefined
  /* Post links name the author by DID (encoded or not); a handle link is left to the address. */
  const actor = decodeURIComponent(m[1]!)
  if (!actor.startsWith('did:')) return undefined
  /*
   * A hidden post's link never names its group: the post shown this session
   * gives its address; one not shown is left to the address, which asks prism.
   */
  if (m[2] === 'hpost') return findShownHiddenPost(actor, decodeURIComponent(m[3]!))?.uri
  return `at://${actor}/${collection(m[2] === 'ppost')}/${decodeURIComponent(m[3]!)}`
}

/** The box id of the column something is shown in, for actions that open beside it (a reply). */
export const ColumnBox = createContext<string>()

/*
 * Inside a Post column, everything opens in that column (with Back), not in
 * a new one: this takes the app address to show there. Composing still opens
 * its own column.
 */
export const InColumnRoute = createContext<((path: string) => void) | undefined>()
