import {createResource, createUniqueId, For, Show} from 'solid-js'

import {app} from '../lexicons'
import {type ReplyChoice, toggleReplyGroup} from '../lib/settings-edits'
import {useApp} from '../state/api-context'
import {Choice, Toggle} from './settings'

/*
 * Who can reply and whether quotes are allowed:
 * Anyone, Nobody, or any of your followers,
 * people you follow, people you mention and your lists. Used by
 * Interaction settings for the defaults, and by the composer per post.
 */
export function InteractionForm(props: {
  reply: ReplyChoice
  onReply: (c: ReplyChoice) => void
  quotes: boolean
  onQuotes: (on: boolean) => void
  /** A reply: the thread's author chose who can reply. */
  replyLocked?: boolean
  /** The lists to offer in place of your public ones (an Umbrae post: your Umbrae lists). */
  lists?: Array<{uri: string; name: string}>
}) {
  const {bridge} = useApp()
  const groupsId = createUniqueId()
  const [publicLists] = createResource(() => (props.lists ? undefined : true), async () => {
    const res = await bridge.clients.appviewClient.call(app.bsky.graph.getLists, {
      actor: bridge.clients.did as never,
      limit: 100,
      purposes: ['curatelist'],
    } as never)
    return (res as unknown as {lists: Array<{uri: string; name: string}>}).lists
  })
  const lists = () => props.lists ?? (publicLists.error ? undefined : publicLists())
  const has = (v: string) => props.reply.mode === 'some' && props.reply.some.includes(v)
  const group = (value: string, label: string) => (
    <label class="lang-opt">
      <input type="checkbox" checked={has(value)} onChange={(e) => props.onReply(toggleReplyGroup(props.reply, value, e.currentTarget.checked))} />
      <span>{label}</span>
    </label>
  )
  return (
    <div class="interaction-form">
      <Show when={props.replyLocked}>
        <p class="muted setting-desc">Reply settings are chosen by the author of the thread</p>
      </Show>
      <Show when={!props.replyLocked}>
        <Choice
          legend="Who can reply"
          name={`${groupsId}-reply`}
          value={props.reply.mode === 'some' ? undefined : props.reply.mode}
          options={[
            {value: 'everybody', label: 'Anyone'},
            {value: 'nobody', label: 'Nobody'},
          ]}
          onChange={(mode) => props.onReply({mode, some: []})}
        />
        <fieldset class="lang-list interaction-groups" aria-describedby={groupsId}>
          <legend class="field-label">Or combine these options:</legend>
          <p id={groupsId} class="sr">
            Set precisely which groups of people can reply to your post
          </p>
          {group('followers', 'Your followers')}
          {group('following', 'People you follow')}
          {group('mention', 'People you mention')}
          <Show when={props.lists || !publicLists.loading} fallback={<span class="muted">Loading lists...</span>}>
            <Show when={props.lists || !publicLists.error} fallback={<span class="muted">Your lists could not be loaded.</span>}>
              <Show when={lists()?.length} fallback={<span class="muted">You don't have any lists yet.</span>}>
                <For each={lists()}>{(l) => group(`list:${l.uri}`, l.name)}</For>
              </Show>
            </Show>
          </Show>
        </fieldset>
      </Show>
      <Toggle id={`${groupsId}-quotes`} label="Allow quote posts" checked={props.quotes} onChange={props.onQuotes} />
    </div>
  )
}
