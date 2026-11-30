import {Show} from 'solid-js'

import {postFeeds} from '#/horizon/umbrae/read'
import {SpaceRecordUri} from '#/horizon/umbrae/rules/uri'

import {groupName} from '../state/umbrae-groups'

/*
 * A hidden post's marks (Umbrae), where a kryphocron post shows its own:
 * "Hidden" beside the author's name, and, on the focused post, the group
 * it's in ("In Only me", "In Followers", "In <your group>", "In a group"),
 * and the community feeds it was sent to,
 *. The group is read from the post's own
 * address.
 */
function groupOf(uri: string): string | undefined {
  const parsed = SpaceRecordUri.parse(uri)
  return parsed.ok ? parsed.value.space.toString() : undefined
}

export function HiddenBadge() {
  return (
    <span class="kryph-badge hidden-badge" title="Only the people it was shared with can see this post">
      Umbrae
      <span class="sr">. Only the people it was shared with can see this post.</span>
    </span>
  )
}

/** `post`: the post's view, whose community feeds (if any) follow the group. */
export function HiddenGroupLabel(props: {uri: string; post?: unknown}) {
  const feeds = () => (props.post ? postFeeds(props.post as {feeds?: unknown}).map((f) => f.name) : [])
  const group = () => {
    const ref = groupOf(props.uri)
    return ref ? groupName(ref) : undefined
  }
  return (
    <Show when={group()}>
      {(g) => (
        <span class="post-audience" title="Only members of this group can see this post">
          <span aria-hidden="true"> · </span>
          <span class="sr">Umbrae, </span>
          {g() === 'A group' ? 'In a group' : `In ${g()}`}
          <Show when={feeds().length}>
            <span aria-hidden="true"> · </span>
            {feeds().length === 1 ? 'Feed: ' : 'Feeds: '}
            {feeds().join(', ')}
          </Show>
        </span>
      )}
    </Show>
  )
}
