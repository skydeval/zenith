import {Show} from 'solid-js'

import {SpaceRecordUri} from '#/horizon/umbrae/rules/uri'

import {groupName} from '../state/umbrae-groups'

/*
 * A hidden post's marks (Umbrae), where a kryphocron post shows its own:
 * "Hidden" beside the author's name, and, on the focused post, the group
 * it's in ("In Only me", "In Followers", "In <your group>", "In a group"),
 *. The group is read from the post's own
 * address.
 */
function groupOf(uri: string): string | undefined {
  const parsed = SpaceRecordUri.parse(uri)
  return parsed.ok ? parsed.value.space.toString() : undefined
}

export function HiddenBadge() {
  return (
    <span class="kryph-badge hidden-badge" title="Only members of its group can see this post">
      Hidden
      <span class="sr">. Only members of its group can see this post.</span>
    </span>
  )
}

export function HiddenGroupLabel(props: {uri: string}) {
  const group = () => {
    const ref = groupOf(props.uri)
    return ref ? groupName(ref) : undefined
  }
  return (
    <Show when={group()}>
      {(g) => (
        <span class="post-audience" title="Only members of this group can see this post">
          <span aria-hidden="true"> · </span>
          <span class="sr">Hidden, </span>
          {g() === 'A group' ? 'In a group' : `In ${g()}`}
        </span>
      )}
    </Show>
  )
}
