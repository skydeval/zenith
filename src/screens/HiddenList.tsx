import {A, useNavigate, useParams} from '@solidjs/router'
import {createEffect, createSignal, createUniqueId, For, on, Show, untrack} from 'solid-js'

import {Avatar} from '../components/Avatar'
import {Dialog} from '../components/Dialog'
import {umbraeAvailable} from '../horizon/umbrae'
import {app} from '../lexicons'
import {focusAfter} from '../lib/focus'
import {displayName, profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {showError, showMessage} from '../state/interactions'
import {setScreenTitle} from '../state/titles'
import {editHiddenList, HIDDEN_PURPOSE_LABEL, hiddenListAudience, type HiddenList, hiddenListByKey, hiddenListPath, hiddenLists, removeHiddenList} from '../state/umbrae-lists'
import type {ProfileBasic} from '../types'
import {ListEditor as PeopleEditor} from './settings/Audiences'

/*
 * One of your Umbrae lists (block, mute or user list in your Only me
 * group): seen by no one else, and nobody can tell who's on it. Its people,
 * with Edit (name and people, in place) and Delete. A block or mute list
 * applies at once wherever Horizon reads; an Umbrae user list has no feed
 * yet (prism serves none).
 */
const MAX_LIST_MEMBERS = 5000

export function HiddenListScreen() {
  const params = useParams<{rkey: string}>()
  const navigate = useNavigate()
  const list = () => hiddenListByKey(decodeURIComponent(params.rkey))
  const titleId = createUniqueId()
  const [editing, setEditing] = createSignal(false)
  const [confirmDelete, setConfirmDelete] = createSignal(false)

  createEffect(() => {
    const l = list()
    if (l) setScreenTitle(l.list.name)
  })

  const remove = async (l: HiddenList) => {
    setConfirmDelete(false)
    try {
      await removeHiddenList(l)
      showMessage('List deleted')
      navigate(l.list.purpose === 'curate' ? '/lists' : '/moderation/modlists')
    } catch (e) {
      showError(`Couldn’t delete the list: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  return (
    <section aria-labelledby={titleId}>
      <Show
        when={list()}
        fallback={
          <p class="muted pad" id={titleId}>
            {hiddenLists().length ? 'This list isn’t one of yours any more.' : 'Loading…'}
          </p>
        }
      >
        {(l) => (
          <>
            <header class="list-head">
              <div>
                <h1 id={titleId}>{l().list.name}</h1>
                <p class="muted">
                  <span class="kryph-badge hidden-badge">Umbrae</span> {HIDDEN_PURPOSE_LABEL[l().list.purpose]} · {hiddenListAudience(l())}
                </p>
                <Show when={l().list.description}>
                  <p class="profile-bio">{l().list.description}</p>
                </Show>
              </div>
              <Show when={umbraeAvailable()}>
                <div class="profile-actions">
                  <button
                    id={`${titleId}-edit`}
                    type="button"
                    class="btn"
                    aria-expanded={editing()}
                    onClick={() => {
                      setEditing(!editing())
                      focusAfter(editing() ? '#audience-name' : `#${titleId}-edit`)
                    }}
                  >
                    Edit
                  </button>
                  <button type="button" class="btn danger" onClick={() => setConfirmDelete(true)}>
                    Delete
                  </button>
                </div>
              </Show>
            </header>
            <Show when={editing()}>
              <div class="inline-editor pad" role="group" aria-label={`Edit ${l().list.name}`}>
                <PeopleEditor
                  noun="list"
                  max={MAX_LIST_MEMBERS}
                  entry={{name: l().list.name, members: l().items.map((i) => i.subject)}}
                  onCancel={() => {
                    setEditing(false)
                    focusAfter(`#${titleId}-edit`)
                  }}
                  onSave={async (name, members) => {
                    if (!name.trim()) throw new Error('Please give your list a name.')
                    await editHiddenList(l(), {name: name.trim(), description: l().list.description, members})
                    setEditing(false)
                    focusAfter(`#${titleId}-edit`)
                  }}
                />
              </div>
            </Show>
            <Show when={!editing()}>
              <ListPeople dids={l().items.map((i) => i.subject)} label={`People on ${l().list.name}`} />
            </Show>
            <Dialog open={confirmDelete()} onClose={() => setConfirmDelete(false)} title="Delete this list?" description="If you delete this list, you won't be able to recover it.">
              <div class="dialog-actions">
                <button type="button" class="btn" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
                <button type="button" class="btn danger" onClick={() => void remove(l())}>
                  Delete
                </button>
              </div>
            </Dialog>
          </>
        )}
      </Show>
    </section>
  )
}

/** The people on a list, their profiles looked up as plain signals (nothing suspends the column). */
export function ListPeople(props: {dids: string[]; label: string}) {
  const {bridge} = useApp()
  const [people, setPeople] = createSignal(new Map<string, ProfileBasic>(), {equals: false})
  createEffect(
    on(
      () => props.dids,
      (list) => {
        const missing = list.filter((d) => !untrack(people).has(d))
        for (let i = 0; i < missing.length; i += 25) {
          void bridge.clients.appviewClient.call(app.bsky.actor.getProfiles, {actors: missing.slice(i, i + 25) as never}).then(
            (res) => setPeople((m) => ((res as unknown as {profiles: ProfileBasic[]}).profiles.forEach((p) => m.set(p.did, p)), m)),
            () => {},
          )
        }
      },
    ),
  )
  return (
    <Show when={props.dids.length} fallback={<p class="muted pad">This list is empty.</p>}>
      <ul class="people" aria-label={props.label}>
        <For each={props.dids}>
          {(did) => {
            const p = () => people().get(did)
            return (
              <li class="person">
                <A href={profilePath(p()?.handle ?? did)} class="person-link">
                  <Avatar profile={p() ?? {did, handle: did}} size={40} noCard />
                  <span class="person-names">
                    <b>{p() ? displayName(p()!) : did}</b>
                    <Show when={p()}>{(pp) => <span class="handle">@{pp().handle}</span>}</Show>
                  </span>
                </A>
              </li>
            )
          }}
        </For>
      </ul>
    </Show>
  )
}

/** Your Umbrae lists of these kinds, for the Lists pages. */
export function HiddenListRows(props: {purposes: HiddenList['list']['purpose'][]; label: string}) {
  const shown = () => hiddenLists().filter((l) => props.purposes.includes(l.list.purpose))
  return (
    <Show when={shown().length}>
      <h2 class="pad list-section-title">Umbrae lists</h2>
      <p class="muted pad">Kept off the public network: only you, or the group or community you shared one with, can see it.</p>
      <ul class="people" aria-label={props.label}>
        <For each={shown()}>
          {(l) => (
            <li class="person">
              <A href={hiddenListPath(l)} class="person-link">
                <span class="person-names">
                  <b>{l.list.name}</b>
                  <span class="handle">
                    {HIDDEN_PURPOSE_LABEL[l.list.purpose]} · {l.items.length} {l.items.length === 1 ? 'person' : 'people'} · {hiddenListAudience(l)}
                  </span>
                  <Show when={l.list.description}>{(d) => <span class="person-bio">{d()}</span>}</Show>
                </span>
              </A>
            </li>
          )}
        </For>
      </ul>
    </Show>
  )
}
