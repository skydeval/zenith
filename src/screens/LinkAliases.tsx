import {useNavigate, useParams} from '@solidjs/router'
import {createSignal, onMount, Show} from 'solid-js'

import {starterPackOf} from '../lib/link-aliases'
import {useApp} from '../state/api-context'

/*
 * the shared link shapes that Zenith writes differently: a shared link from
 * the shared code opens the same page here, in place (a column's own address too).
 * A handle in the link is turned into the account's DID where the page needs
 * one; a short starter pack link is expanded first.
 */

type Params = Record<string, string | undefined>

function Forward(props: {to: (p: Params, did: (actor: string) => Promise<string>) => Promise<string> | string}) {
  const params = useParams()
  const navigate = useNavigate()
  const {api} = useApp()
  const [failed, setFailed] = createSignal(false)
  const did = async (actor: string) => {
    const a = decodeURIComponent(actor)
    if (a.startsWith('did:')) return a
    const p = (await api.profile(a)) as {did: string}
    return p.did
  }
  onMount(() => {
    void Promise.resolve()
      .then(() => props.to(params as Params, did))
      .then(
        (path) => navigate(path, {replace: true}),
        () => setFailed(true),
      )
  })
  return (
    <Show when={failed()} fallback={<p class="muted pad" role="status">Loading…</p>}>
      <p class="muted pad" role="alert">This link couldn’t be opened.</p>
    </Show>
  )
}

const enc = encodeURIComponent

/** the shared list link: /profile/<name>/lists/<rkey>. */
export const AliasList = () => <Forward to={async (p, did) => `/list/${enc(await did(p.actor!))}/${p.rkey}`} />

/** the shared feed link: /profile/<name>/feed/<rkey> (the feed page reads a handle itself). */
export const AliasFeed = () => <Forward to={(p) => `/feed/${p.actor}/${p.rkey}`} />

/** the shared feed likes: /profile/<name>/feed/<rkey>/liked-by. */
export const AliasFeedLikes = () => <Forward to={async (p, did) => `/feed/${enc(await did(p.actor!))}/${p.rkey}/liked-by`} />

/** the shared profile search: /profile/<name>/search, as a search of their posts. */
export const AliasProfileSearch = () => <Forward to={(p) => `/search?q=${enc(`from:${decodeURIComponent(p.actor!)}`)}`} />

/** the shared feed address for a profile: the profile itself. */
export const AliasProfileRss = () => <Forward to={(p) => `/profile/${p.actor}`} />

/** the shared short starter pack link: /starter-pack-short/<code>, expanded by Bluesky's link service. */
export const AliasStarterPackShort = () => (
  <Forward
    to={async (p) => {
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), 5000)
      try {
        const res = await fetch(`https://go.bsky.app/${enc(p.code!)}`, {headers: {Accept: 'application/json'}, signal: ctl.signal})
        if (!res.ok) throw new Error(String(res.status))
        const sp = starterPackOf(((await res.json()) as {url?: string}).url)
        if (!sp) throw new Error('Not a starter pack')
        return `/starter-pack/${enc(sp.name)}/${enc(sp.rkey)}`
      } finally {
        clearTimeout(t)
      }
    }}
  />
)

/** the shared other pages, to their nearest here. */
export const AliasPage = (props: {to: string}) => <Forward to={() => props.to} />
