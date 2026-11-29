import {Show} from 'solid-js'

import {displayName} from '../lib/paths'
import {useApp} from '../state/api-context'
import {isFollowing, toggleFollow} from '../state/follows'
import {canSubscribe, isSubscribed, toggleSubscribe} from '../state/labeler-subscription'
import type {ProfileDetailed} from '../types'
import {asksToFollow, RequestFollowButton} from './PrivateAccountRequest'

/*
 * Follow, or for a labeler Subscribe / Unsubscribe in its place, or for a
 * Private account you can't see yet Request to follow.
 * A labeler that can't be subscribed to (the app's own, always on)
 * gets neither. `tabIndex`: -1 on a hover card, whose profile link is the
 * way in by keyboard.
 */
export function FollowButton(props: {profile: ProfileDetailed; tabIndex?: number}) {
  const {bridge} = useApp()
  const p = () => props.profile
  return (
    <Show
      when={p().associated?.labeler}
      fallback={
        <Show when={!asksToFollow(p().did)} fallback={<RequestFollowButton profile={p()} tabIndex={props.tabIndex} />}>
          <button
            type="button"
            class="btn follow-btn"
            tabIndex={props.tabIndex}
            classList={{primary: !isFollowing(p())}}
            onClick={() => toggleFollow(bridge.clients.pdsClient, p())}
          >
            {/* Its words carry the state (no pressed state as well); following, it says what a press does. */}
            {isFollowing(p()) ? 'Following' : 'Follow'}
            <span class="sr">
              {' '}
              {displayName(p())}
              {isFollowing(p()) ? ', press to unfollow' : ''}
            </span>
          </button>
        </Show>
      }
    >
      <Show when={canSubscribe(p().did)}>
        <button
          type="button"
          class="btn follow-btn"
          tabIndex={props.tabIndex}
          classList={{primary: !isSubscribed(p().did)}}
          onClick={() => toggleSubscribe(p().did)}
        >
          {isSubscribed(p().did) ? 'Unsubscribe' : 'Subscribe to Labeler'}
          <span class="sr"> {displayName(p())}</span>
        </button>
      </Show>
    </Show>
  )
}
