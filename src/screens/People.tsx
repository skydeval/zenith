import {useParams} from '@solidjs/router'
import {onMount, Show} from 'solid-js'

import {PeopleList} from '../components/PeopleList'
import {followers, follows, knownFollowers, likedBy, repostedBy} from '../horizon/extras'
import {postUri} from '../lib/paths'
import {useApp} from '../state/api-context'
import {generatorUri} from '../state/saved-feeds'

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
export function People(props: {kind: Kind; kryphocron?: boolean}) {
  const params = useParams<{actor?: string; did?: string; rkey?: string}>()
  const {bridge} = useApp()
  const actor = () => decodeURIComponent(params.actor ?? params.did ?? '')
  onMount(() => {
    document.title = `${TITLE[props.kind]} · Horizon`
  })
  const load = (cursor?: string) => {
    switch (props.kind) {
      case 'followers':
        return followers(bridge, actor(), cursor)
      case 'follows':
        return follows(bridge, actor(), cursor)
      case 'known-followers':
        return knownFollowers(bridge, actor(), cursor)
      case 'liked-by':
        return likedBy(bridge, postUri(actor(), decodeURIComponent(params.rkey!), props.kryphocron), cursor)
      case 'feed-liked-by':
        return likedBy(bridge, generatorUri(actor(), decodeURIComponent(params.rkey!)), cursor)
      case 'reposted-by':
        return repostedBy(bridge, postUri(actor(), decodeURIComponent(params.rkey!), props.kryphocron), cursor)
    }
  }
  return (
    <section aria-labelledby="people-title">
      <div class="screen-head">
        <h1 id="people-title">{TITLE[props.kind]}</h1>
      </div>
      <Show when={`${props.kind}:${actor()}:${params.rkey ?? ''}`} keyed>
        <PeopleList label={TITLE[props.kind]} load={load} />
      </Show>
    </section>
  )
}
