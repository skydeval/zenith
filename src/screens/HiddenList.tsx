import {A, useNavigate, useParams} from '@solidjs/router'
import {accountLabel} from '../state/handles'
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
import {
  editHiddenList,
  HIDDEN_PURPOSE_LABEL,
  hiddenListAudience,
  type HiddenList,
  hiddenListByKey,
  hiddenListPath,
  hiddenLists,
  isModPurpose,
  type ListAction,
  listPicture,
  myListAction,
  removeHiddenList,
  setMyListAction,
} from '../state/umbrae-lists'
import {OptionCards} from '../components/OptionCards'
import {ListIcon} from '../components/Icons'
import {compressImage} from '../../shims/gallery'
import {AVATAR, drawFrame, loadImage} from '../lib/crop'
import type {ProfileBasic} from '../types'
import {ListEditor as PeopleEditor} from './settings/Audiences'
import {MakePackDialog} from './UmbraePack'

/*
 * One of your Umbrae lists: seen only by you, or the group or community it's
 * shared with, and nobody else can tell who's on it. Its picture, its people,
 * with Edit (name and people, in place) and Delete. A moderation list
 * applies to you as you choose here, mute or block (your own subscription to
 * it, Umbrae 0.10); an Umbrae user list has no feed yet (prism serves none).
 */
const MAX_LIST_MEMBERS = 5000

/* A new picture for a list, centred and squared (the list editor frames one by hand). */
async function squarePicture(file: File): Promise<{path: string; mime: string}> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image.')
  const src = URL.createObjectURL(file)
  try {
    const framed = drawFrame(await loadImage(src), AVATAR, {zoom: 1, x: 0.5, y: 0.5})
    const out = await compressImage(
      {alt: '', source: {id: 'list-avatar', path: framed.path, width: framed.width, height: framed.height, mime: 'image/png'}},
      {maxDimension: AVATAR.width, maxSize: 1_000_000},
    )
    return {path: out.path, mime: out.mime}
  } finally {
    URL.revokeObjectURL(src)
  }
}

/** The list's picture, or a list mark where it has none. */
function ListPicture(props: {list: HiddenList; size: number}) {
  return (
    <span class="list-pic-preview" classList={{empty: !listPicture(props.list)}} style={{width: `${props.size}px`, height: `${props.size}px`, 'border-radius': `${Math.round(props.size / 6)}px`}}>
      <Show
        when={listPicture(props.list)}
        fallback={
          <span class="list-pic-empty" aria-hidden="true">
            <ListIcon />
          </span>
        }
      >
        {(src) => <img src={src()} alt="" />}
      </Show>
    </span>
  )
}

export function HiddenListScreen() {
  const params = useParams<{rkey: string}>()
  const navigate = useNavigate()
  const list = () => hiddenListByKey(decodeURIComponent(params.rkey))
  const titleId = createUniqueId()
  const [editing, setEditing] = createSignal(false)
  const [confirmDelete, setConfirmDelete] = createSignal(false)
  const [makingPack, setMakingPack] = createSignal(false)

  createEffect(() => {
    const l = list()
    if (l) setScreenTitle(l.list.name)
  })

  let fileInput: HTMLInputElement | undefined
  let pictureBtn: HTMLButtonElement | undefined
  const [pictureBusy, setPictureBusy] = createSignal(false)
  const changePicture = async (l: HiddenList, file: File | null) => {
    setPictureBusy(true)
    try {
      await editHiddenList(l, {name: l.list.name, description: l.list.description, picture: file ? await squarePicture(file) : null})
      showMessage(file ? 'Picture changed' : 'Picture removed')
      focusAfter(() => pictureBtn)
    } catch (e) {
      showError(`Couldn’t change the picture: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setPictureBusy(false)
    }
  }
  const switchAction = async (l: HiddenList, action: ListAction) => {
    try {
      await setMyListAction(l, action)
      showMessage(action === 'mute' ? 'This list now mutes the people on it, for you' : 'This list now blocks the people on it, for you')
    } catch (e) {
      showError(`Couldn’t change it: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const remove = async (l: HiddenList) => {
    setConfirmDelete(false)
    try {
      await removeHiddenList(l)
      showMessage('List deleted')
      navigate(l.list.purpose === 'curate' || l.list.purpose === 'reference' ? '/lists' : '/moderation/modlists')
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
              <div class="hidden-list-pic">
                <ListPicture list={l()} size={88} />
                <Show when={umbraeAvailable()}>
                  <input
                    ref={fileInput}
                    class="sr"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0]
                      e.currentTarget.value = ''
                      if (file) void changePicture(l(), file)
                    }}
                  />
                  <button ref={pictureBtn} type="button" class="list-pic-btn" aria-busy={pictureBusy()} onClick={() => fileInput?.click()}>
                    {l().list.avatar ? 'Change picture' : 'Add picture'}
                  </button>
                  <Show when={l().list.avatar}>
                    <button type="button" class="list-pic-btn" aria-busy={pictureBusy()} onClick={() => void changePicture(l(), null)}>
                      Remove picture
                    </button>
                  </Show>
                </Show>
              </div>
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
                  {/* A shared user list can carry a starter pack, for the same audience (v0.10.6). */}
                  <Show when={(l().list.purpose === 'curate' || l().list.purpose === 'reference') && l().space}>
                    <button type="button" class="btn" onClick={() => setMakingPack(true)}>
                      Make starter pack
                    </button>
                  </Show>
                  <button type="button" class="btn danger" onClick={() => setConfirmDelete(true)}>
                    Delete
                  </button>
                </div>
              </Show>
            </header>
            <Show when={makingPack()}>
              <MakePackDialog list={l()} onClose={() => setMakingPack(false)} />
            </Show>
            {/* A moderation list applies to you as you choose, and you can switch (Umbrae 0.10). */}
            <Show when={isModPurpose(l().list.purpose) && umbraeAvailable()}>
              <div class="pad">
                <OptionCards
                  legend="For you, this list"
                  name={`${titleId}-action`}
                  value={myListAction(l()) ?? ('' as ListAction)}
                  options={[
                    {value: 'mute', label: 'Mutes', detail: 'Mutes everyone on it'},
                    {value: 'block', label: 'Blocks', detail: 'Blocks everyone on it'},
                  ]}
                  onChange={(v) => void switchAction(l(), v)}
                />
                <Show when={!myListAction(l())}>
                  <p class="muted setting-desc">It doesn’t apply to you yet. Choose Mutes or Blocks to use it.</p>
                </Show>
              </div>
            </Show>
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
                    <b>{p() ? displayName(p()!) : accountLabel(did)}</b>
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
                <ListPicture list={l} size={40} />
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
