import {useParams, useSearchParams} from '@solidjs/router'
import {createUniqueId, onMount, Show} from 'solid-js'

import {PeopleList} from '../components/PeopleList'
import {revealFollowers, revealFollows} from '../horizon/reveal-reads'
import {ignoringBlocks} from '../state/reveal-mode'
import {followers, follows, knownFollowers, likedBy, repostedBy} from '../horizon/extras'
import {postUri} from '../lib/paths'
import {useApp} from '../state/api-context'
import {generatorUri} from '../state/saved-feeds'
import {setScreenTitle} from '../state/titles'

type Kind = 'followers' | 'follows' | 'known-followers' | 'liked-by' | 'reposted-by' | 'feed-liked-by'
const TITLE: Record<Kind, string> = {
  followers: 'Followers',
  follows: 'Following',
  'known-followers': 'Followers you know',
  'liked-by': 'Liked by',
  'feed-liked-by': 'Liked by',
  'reposted-by': 'Reposted by',
}

/** Followers and following of a profile, or who liked or reposted a post. */
/** `uri`: the post, when shown in a column rather than at an address; `inColumn`: the column has its own title. */
export function People(props: {kind: Kind; kryphocron?: boolean; uri?: string; inColumn?: boolean}) {
  const params = useParams<{actor?: string; did?: string; rkey?: string}>()
  const {bridge} = useApp()
  const actor = () => decodeURIComponent(params.actor ?? params.did ?? '')
  onMount(() => {
    setScreenTitle(TITLE[props.kind])
  })
  /* Opened from a revealed profile: the whole list, past the block (nobody left out for a block with you). */
  const [search] = useSearchParams()
  const acrossBlock = <T,>(normal: () => Promise<T>, past: () => Promise<T>): Promise<T> =>
    ignoringBlocks() && search.revealed !== undefined ? past() : normal()
  const load = (cursor?: string) => {
    switch (props.kind) {
      case 'followers':
        return acrossBlock(() => followers(bridge, actor(), cursor), () => revealFollowers(bridge.clients.pdsClient, actor(), cursor).then((r) => ({items: r.followers as never[], cursor: r.cursor})))
      case 'follows':
        return acrossBlock(() => follows(bridge, actor(), cursor), () => revealFollows(bridge.clients.pdsClient, actor(), cursor).then((r) => ({items: r.follows as never[], cursor: r.cursor})))
      case 'known-followers':
        return knownFollowers(bridge, actor(), cursor)
      case 'liked-by':
        return likedBy(bridge, props.uri ?? postUri(actor(), decodeURIComponent(params.rkey!), props.kryphocron), cursor)
      case 'feed-liked-by':
        return likedBy(bridge, generatorUri(actor(), decodeURIComponent(params.rkey!)), cursor)
      case 'reposted-by':
        return repostedBy(bridge, props.uri ?? postUri(actor(), decodeURIComponent(params.rkey!), props.kryphocron), cursor)
    }
  }
  /* Under the column's own title heading. */
  const titleId = createUniqueId()
  return (
    <section aria-labelledby={props.inColumn ? undefined : titleId} aria-label={props.inColumn ? TITLE[props.kind] : undefined}>
      <Show when={!props.inColumn}>
        <div class="screen-head">
          <h3 id={titleId}>{TITLE[props.kind]}</h3>
        </div>
      </Show>
      <Show when={`${props.kind}:${props.uri ?? actor()}:${params.rkey ?? ''}`} keyed>
        {/* Who liked or reposted a post: Mute and Block right there, beside Follow. */}
        <PeopleList label={TITLE[props.kind]} load={load} moderate={props.kind === 'liked-by' || props.kind === 'reposted-by'} followsYou={props.kind === 'liked-by' || props.kind === 'reposted-by' || props.kind === 'feed-liked-by'} />
      </Show>
    </section>
  )
}
