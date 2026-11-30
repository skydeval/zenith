import {A, useNavigate, useParams} from '@solidjs/router'
import {createEffect, createResource, createSignal, createUniqueId, For, onCleanup, Show, useContext} from 'solid-js'

import {getServedHiddenList} from '#/horizon/umbrae/list-subscriptions'
import {getCurrentClients} from '#/horizon/routing/current-clients'

import {Dialog} from '../components/Dialog'
import {umbraeAvailable, umbraeReadable} from '../horizon/umbrae'
import {bulkWriteFollows} from '#/screens/Onboarding/util'

import {app} from '../lexicons'
import {profilePath} from '../lib/paths'
import {markFollowed} from '../state/follows'
import type {ProfileBasic} from '../types'
import {openRoute} from '../state/deck'
import {showError, showMessage} from '../state/interactions'
import {ColumnBox} from '../state/open-post'
import {setScreenTitle} from '../state/titles'
import {type HiddenList} from '../state/umbrae-lists'
import {umbraeFeedPath} from './UmbraeFeed'
import {makeUmbraeStarterPack, myListOptOuts, umbraeFeeds, optOutOfList, removeUmbraeRecord, type StarterPackView, umbraeRecordsVersion, umbraeStarterPack, umbraeStarterPacks} from '../state/umbrae-records'
import {ListPeople} from './HiddenList'

/*
 * Umbrae starter packs (v0.10.6): a pack built on one of your Umbrae user
 * lists, seen only by the list's audience (its group, your followers, or a
 * community). Someone on the list can leave themselves out of packs built
 * on it; prism then leaves them out of every such pack.
 */

export const umbraePackPath = (uri: string) => `/umbrae-pack/${encodeURIComponent(uri)}`

/** A pack holds at most this many feeds (Umbrae's rule). */
const MAX_PACK_FEEDS = 3

/** Umbrae list → Make starter pack: a name and description, in the list's own audience. */
export function MakePackDialog(props: {list: HiddenList; onClose: () => void}) {
  const id = createUniqueId()
  const box = useContext(ColumnBox)
  const [name, setName] = createSignal(props.list.list.name)
  const [description, setDescription] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  /* Up to three of your Umbrae feeds for the same audience can go in the pack. */
  const [feeds] = createResource(
    () => props.list.space,
    (space) =>
      umbraeFeeds({space}).then(
        (all) => all.filter((f) => f.creator.did === getCurrentClients()?.did && f.cid),
        () => [],
      ),
  )
  const [picked, setPicked] = createSignal<string[]>([])
  const pick = (uri: string, on: boolean) => setPicked((p) => (on ? [...p, uri].slice(0, MAX_PACK_FEEDS) : p.filter((u) => u !== uri)))
  const go = async (e: Event) => {
    e.preventDefault()
    if (busy() || !name().trim() || !props.list.space) return
    setBusy(true)
    try {
      const made = await makeUmbraeStarterPack({
        audience: props.list.space,
        name: name(),
        description: description(),
        list: {uri: props.list.uri, rkey: props.list.rkey, members: props.list.items.map((i) => i.subject)},
        feeds: (feeds() ?? []).filter((f) => picked().includes(f.uri)).map((f) => ({uri: f.uri, cid: f.cid})),
      })
      showMessage('Starter pack made')
      props.onClose()
      openRoute(umbraePackPath(made.uri), box)
    } catch (err) {
      showError(err instanceof Error ? err.message : 'The starter pack couldn’t be made.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onClose={props.onClose} title="Make a starter pack" description="Built on this list, for the same people who can see the list.">
      <form class="dialog-form" onSubmit={(e) => void go(e)}>
        <div class="form-field">
          <label for={`${id}-n`} class="form-label">
            Name
          </label>
          <input id={`${id}-n`} class="input" maxLength={50} value={name()} onInput={(e) => setName(e.currentTarget.value)} />
        </div>
        <div class="form-field">
          <label for={`${id}-d`} class="form-label">
            Description
          </label>
          <textarea id={`${id}-d`} class="input" maxLength={300} rows={3} value={description()} onInput={(e) => setDescription(e.currentTarget.value)} />
        </div>
        <Show when={feeds()?.length}>
          <fieldset class="pack-feeds">
            <legend class="form-label">Feeds (up to {MAX_PACK_FEEDS})</legend>
            <For each={feeds()}>
              {(f) => (
                <label class="check-row">
                  <input
                    type="checkbox"
                    checked={picked().includes(f.uri)}
                    disabled={!picked().includes(f.uri) && picked().length >= MAX_PACK_FEEDS}
                    onChange={(e) => pick(f.uri, e.currentTarget.checked)}
                  />
                  {f.displayName}
                </label>
              )}
            </For>
          </fieldset>
        </Show>
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" class="btn primary" aria-disabled={busy() || !name().trim()} aria-busy={busy()}>
            Make it
          </button>
        </div>
      </form>
    </Dialog>
  )
}

export function UmbraePackScreen() {
  const params = useParams<{id: string}>()
  const navigate = useNavigate()
  const titleId = createUniqueId()
  const uri = () => decodeURIComponent(params.id)
  const me = () => getCurrentClients()?.did
  const [pack, {refetch}] = createResource(
    () => (umbraeReadable() ? {uri: uri(), v: umbraeRecordsVersion()} : undefined),
    (k) => umbraeStarterPack(k.uri).catch(() => undefined),
  )
  const [optOuts, {refetch: refetchOptOuts}] = createResource(
    () => (umbraeAvailable() ? umbraeRecordsVersion() + 1 : undefined),
    () => myListOptOuts().catch(() => []),
  )
  createEffect(() => {
    const p = pack()
    if (p) setScreenTitle(p.name)
  })
  /* A pack just made reaches prism a moment later: ask again for a while before saying it can't be found. */
  const [tries, setTries] = createSignal(0)
  const waiting = () => !pack.loading && !pack() && tries() < 10
  createEffect(() => {
    if (!waiting()) return
    const t = setTimeout(() => {
      setTries((n) => n + 1)
      void refetch()
    }, 2000)
    onCleanup(() => clearTimeout(t))
  })
  const own = () => pack()?.creator.did === me()
  /* The pack's feeds by name, from the Umbrae feeds you may see. */
  const [feedNames] = createResource(
    () => (pack()?.feeds.length ? pack()!.space : undefined),
    (space) => umbraeFeeds({space}).then((all) => new Map(all.map((f) => [f.uri, f.displayName])), () => new Map<string, string>()),
  )
  /* The pack's list as prism serves it: its kind decides whether people on it can opt out, and its CID is what an opt-out names. */
  const [served] = createResource(
    () => pack()?.list,
    (list) => {
      const c = getCurrentClients()
      return c ? getServedHiddenList(c.pdsClient, list).catch(() => undefined) : undefined
    },
  )
  const isReference = () => served()?.list.purpose === 'reference'
  /*
   * Follow all: ordinary public follows of everyone in it you don't follow
   * yet (nor block, nor are blocked by, nor muted). They don't name the pack,
   * which nobody outside its audience may see.
   */
  const [following, setFollowing] = createSignal(false)
  const followAll = async () => {
    const p = pack()
    const c = getCurrentClients()
    if (!p || !c || following()) return
    setFollowing(true)
    try {
      const others = p.accounts.filter((d) => d !== c.did)
      const dids: string[] = []
      for (let i = 0; i < others.length; i += 25) {
        const res = (await c.appviewClient.call(app.bsky.actor.getProfiles, {actors: others.slice(i, i + 25) as never})) as unknown as {profiles: ProfileBasic[]}
        for (const s of res.profiles) if (!s.viewer?.blocking && !s.viewer?.blockedBy && !s.viewer?.muted && !s.viewer?.following) dids.push(s.did)
      }
      const uris = await bulkWriteFollows(c.pdsClient, c.appviewClient, dids)
      for (const [did, uri] of uris) markFollowed(did, uri)
      showMessage(dids.length ? 'All accounts have been followed!' : 'You already follow everyone here')
    } catch {
      showError('An error occurred while trying to follow all')
    } finally {
      setFollowing(false)
    }
  }
  /*
   * Your opt-out shows at once: prism takes it in a moment later, so until
   * then this screen goes by what you just did (an opt-out's address, or
   * null once you took it back).
   */
  const [local, setLocal] = createSignal<{uri: string} | null>()
  const myOptOut = () => {
    const l = local()
    if (l !== undefined) return l ?? undefined
    const list = pack()?.list
    return list ? optOuts()?.find((o) => o.list === list) : undefined
  }
  const accounts = () => {
    const base = pack()?.accounts ?? []
    const self = me()
    if (!self) return base
    if (myOptOut()) return base.filter((d) => d !== self)
    return local() === null && !base.includes(self) ? [...base, self] : base
  }
  const [busy, setBusy] = createSignal(false)
  const leave = async () => {
    const list = pack()?.list
    const c = getCurrentClients()
    if (!list || !c || busy()) return
    setBusy(true)
    try {
      const cid = served()?.list.cid ?? (await getServedHiddenList(c.pdsClient, list))?.list.cid
      if (!cid) throw new Error('That list can’t be read just now.')
      setLocal(await optOutOfList({uri: list, cid}))
      showMessage('You’re left out of packs built on this list')
      void refetchOptOuts()
      void refetch()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'That didn’t work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const undo = async (optOutUri: string) => {
    setBusy(true)
    try {
      await removeUmbraeRecord(optOutUri)
      setLocal(null)
      showMessage('You can be in packs built on this list again')
      void refetchOptOuts()
      void refetch()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'That didn’t work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  const [confirmDelete, setConfirmDelete] = createSignal(false)
  const remove = async (p: StarterPackView) => {
    setConfirmDelete(false)
    try {
      await removeUmbraeRecord(p.uri)
      showMessage('Starter pack deleted')
      navigate(profilePath(p.creator.did))
    } catch (e) {
      showError(e instanceof Error ? e.message : 'That didn’t work. Try again.')
    }
  }
  return (
    <section aria-labelledby={titleId}>
      <Show when={(!pack.loading && !waiting()) || pack()} fallback={<p class="muted pad">Loading…</p>}>
        <Show
          when={pack()}
          fallback={
            <p class="muted pad" id={titleId}>
              That starter pack can’t be found, or it isn’t shared with you.
            </p>
          }
        >
          {(p) => (
            <>
              <div class="screen-head sp-head">
                <div>
                  <h1 id={titleId}>{p().name}</h1>
                  <p class="muted">
                    <span class="kryph-badge hidden-badge">Umbrae</span> Starter pack by <A href={profilePath(p().creator.did)}>@{p().creator.handle}</A>
                  </p>
                </div>
                <div class="row-actions">
                  <Show when={p().accounts.some((d) => d !== me())}>
                    <button type="button" class="btn primary" aria-disabled={following()} aria-busy={following()} onClick={() => void followAll()}>
                      {following() ? 'Following…' : 'Follow all'}
                    </button>
                  </Show>
                  <Show when={own()}>
                    <button type="button" class="btn danger" onClick={() => setConfirmDelete(true)}>
                      Delete
                    </button>
                  </Show>
                </div>
              </div>
              <Show when={p().description}>
                <p class="pad profile-bio">{p().description}</p>
              </Show>
              {/* Only a starter pack list (reference) honours opt-outs; a plain user list doesn't, so it isn't offered there. */}
              <Show when={!own() && p().list && (isReference() || myOptOut())}>
                <div class="pad umbrae-optout">
                  <Show
                    when={myOptOut()}
                    fallback={
                      <Show when={accounts().includes(me() ?? '')}>
                        <p class="muted">You’re on the list this pack is built on.</p>
                        <button type="button" class="btn" aria-busy={busy()} onClick={() => void leave()}>
                          Leave me out of its starter packs
                        </button>
                      </Show>
                    }
                  >
                    {(o) => (
                      <>
                        <p class="muted">You left yourself out of starter packs built on this list.</p>
                        <button type="button" class="btn" aria-busy={busy()} onClick={() => void undo(o().uri)}>
                          Let me be included again
                        </button>
                      </>
                    )}
                  </Show>
                </div>
              </Show>
              <Show when={p().feeds.length}>
                <h2 class="pad list-section-title">Feeds</h2>
                <ul class="people" aria-label={`Feeds in ${p().name}`}>
                  <For each={p().feeds}>
                    {(uri) => (
                      <li class="person">
                        <A href={umbraeFeedPath(uri)} class="person-link">
                          <span class="person-names">
                            <b>{feedNames()?.get(uri) ?? 'Umbrae feed'}</b>
                          </span>
                        </A>
                      </li>
                    )}
                  </For>
                </ul>
                <h2 class="pad list-section-title">People</h2>
              </Show>
              <ListPeople dids={accounts()} label={`People in ${p().name}`} />
              <Dialog open={confirmDelete()} onClose={() => setConfirmDelete(false)} title="Delete this starter pack?" description="The list it’s built on stays.">
                <div class="dialog-actions">
                  <button type="button" class="btn" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </button>
                  <button type="button" class="btn danger" onClick={() => void remove(p())}>
                    Delete
                  </button>
                </div>
              </Dialog>
            </>
          )}
        </Show>
      </Show>
    </section>
  )
}

/** A profile's Umbrae starter packs you may see (they bring its Starter Packs tab). */
export function useUmbraePacks(did: () => string | undefined) {
  const [packs] = createResource(
    () => {
      const d = did()
      return d && umbraeReadable() ? {did: d, v: umbraeRecordsVersion()} : undefined
    },
    (k) => umbraeStarterPacks().then((all) => all.filter((p) => p.creator.did === k.did), () => []),
  )
  return packs
}

/** Those packs, in the Starter Packs tab. */
export function UmbraePackRows(props: {packs: StarterPackView[] | undefined}) {
  const packs = () => props.packs
  return (
    <Show when={packs()?.length}>
      <h2 class="pad list-section-title">Umbrae starter packs</h2>
      <ul class="people" aria-label="Umbrae starter packs">
        <For each={packs()}>
          {(p) => (
            <li class="person">
              <A href={umbraePackPath(p.uri)} class="person-link">
                <span class="person-names">
                  <b>{p.name}</b>
                  <Show when={p.description}>{(d) => <span class="muted">{d()}</span>}</Show>
                </span>
              </A>
            </li>
          )}
        </For>
      </ul>
    </Show>
  )
}
