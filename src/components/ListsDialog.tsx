import {type AtUriString, type DidString} from '@atproto/syntax'
import {createResource, createSignal, For, Show} from 'solid-js'

import {app, com} from '../lexicons'
import {useApp} from '../state/api-context'
import type {ProfileBasic} from '../types'
import {umbraeAvailable} from '../horizon/umbrae'
import {HIDDEN_PURPOSE_LABEL, type HiddenList, hiddenLists, setOnHiddenList} from '../state/umbrae-lists'
import {Avatar} from './Avatar'
import {Dialog} from './Dialog'

/*
 * Add to lists: your lists (user lists and moderation
 * lists), each with Add or Remove for this account. Membership is a
 * listitem record in your repo.
 */
type Row = {list: {uri: string; name: string; purpose: string; avatar?: string}; listItem?: {uri: string}}

export function ListsDialog(props: {profile: ProfileBasic; open: boolean; onClose: () => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const [items, setItems] = createSignal(new Map<string, string | null>(), {equals: false})
  const [busy, setBusy] = createSignal(new Set<string>(), {equals: false})
  const [error, setError] = createSignal<string>()
  const [rows] = createResource(
    () => (props.open ? props.profile.did : undefined),
    async (actor) => {
      const res = (await c.appviewClient.call(app.bsky.graph.getListsWithMembership, {actor: actor as never, limit: 100} as never)) as unknown as {
        listsWithMembership: Row[]
      }
      return res.listsWithMembership
    },
  )
  const itemOf = (r: Row) => (items().has(r.list.uri) ? items().get(r.list.uri) : (r.listItem?.uri ?? null))
  const toggle = async (r: Row) => {
    if (busy().has(r.list.uri)) return
    setBusy((b) => (b.add(r.list.uri), b))
    setError(undefined)
    try {
      const current = itemOf(r)
      if (current) {
        const rkey = current.split('/').pop()!
        await c.pdsClient.call(com.atproto.repo.deleteRecord, {repo: c.did as DidString, collection: 'app.bsky.graph.listitem' as never, rkey})
        setItems((m) => (m.set(r.list.uri, null), m))
      } else {
        const res = (await c.pdsClient.call(com.atproto.repo.createRecord, {
          repo: c.did as DidString,
          collection: 'app.bsky.graph.listitem' as never,
          record: {$type: 'app.bsky.graph.listitem', subject: props.profile.did, list: r.list.uri as AtUriString, createdAt: new Date().toISOString()} as never,
        })) as unknown as {uri: string}
        setItems((m) => (m.set(r.list.uri, res.uri), m))
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy((b) => (b.delete(r.list.uri), b))
    }
  }
  const who = () => props.profile.displayName || `@${props.profile.handle}`
  /* Umbrae lists, after the public ones: only you see them, or who's on them. */
  const hidden = () => (umbraeAvailable() ? hiddenLists() : [])
  const onHidden = (l: HiddenList) => l.items.some((i) => i.subject === props.profile.did)
  const toggleHidden = async (l: HiddenList) => {
    const key = `umbrae:${l.rkey}`
    if (busy().has(key)) return
    setBusy((b) => (b.add(key), b))
    setError(undefined)
    try {
      await setOnHiddenList(l, props.profile.did, !onHidden(l))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy((b) => (b.delete(key), b))
    }
  }
  return (
    <Dialog open={props.open} onClose={props.onClose} title={`Update ${who()} in lists`}>
      <Show when={!rows.error} fallback={<p class="setting-error-inline">Your lists couldn’t be loaded.</p>}>
        <Show when={!rows.loading} fallback={<p class="muted">Loading lists…</p>}>
          <Show when={rows()?.length || hidden().length} fallback={<p class="muted">You have no lists.</p>}>
            <ul class="member-list">
              <For each={rows()}>
                {(r) => (
                  <li class="member">
                    <Avatar profile={{did: r.list.uri, handle: r.list.name, avatar: r.list.avatar}} size={28} />
                    <span class="member-name">
                      {r.list.name}
                      <span class="muted"> · {r.list.purpose.endsWith('#modlist') ? 'Moderation list' : 'User list'}</span>
                    </span>
                    {/* Its words say the action (Add or Remove), so no pressed state on top; busy, it keeps focus. */}
                    <button type="button" class="btn" aria-disabled={busy().has(r.list.uri)} aria-busy={busy().has(r.list.uri)} onClick={() => void toggle(r)}>
                      {itemOf(r) ? 'Remove' : 'Add'}
                      <span class="sr">
                        {' '}
                        {who()} {itemOf(r) ? 'from' : 'to'} {r.list.name}
                      </span>
                    </button>
                  </li>
                )}
              </For>
              <For each={hidden()}>
                {(l) => (
                  <li class="member">
                    <span class="member-name">
                      {l.list.name}
                      <span class="muted"> · {HIDDEN_PURPOSE_LABEL[l.list.purpose]}</span>
                    </span>
                    <button type="button" class="btn" aria-disabled={busy().has(`umbrae:${l.rkey}`)} aria-busy={busy().has(`umbrae:${l.rkey}`)} onClick={() => void toggleHidden(l)}>
                      {onHidden(l) ? 'Remove' : 'Add'}
                      <span class="sr">
                        {' '}
                        {who()} {onHidden(l) ? 'from' : 'to'} {l.list.name}
                      </span>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>
      </Show>
      <Show when={error()}>
        <p class="setting-error-inline" role="alert">
          {error()}
        </p>
      </Show>
      <div class="dialog-actions">
        <button type="button" class="btn primary" onClick={props.onClose}>
          Done
        </button>
      </div>
    </Dialog>
  )
}
