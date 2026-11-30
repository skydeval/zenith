import {createResource, createSignal, createUniqueId, For, Show} from 'solid-js'

import {getCurrentClients} from '#/horizon/routing/current-clients'

import {showError, showMessage} from '../state/interactions'
import {audienceChoices, removeUmbraeRecord, umbraeRecordsVersion, vouchFor, vouchesFor} from '../state/umbrae-records'
import {umbraeReadable} from '../horizon/umbrae'
import {profilePath} from '../lib/paths'
import type {ProfileDetailed} from '../types'
import {Dialog} from './Dialog'

/*
 * Umbrae vouches (v0.10.6 verifications): you vouch for someone to one of
 * your audiences, with their handle and name as they are now. People in
 * that audience see "Vouched for by …" on their profile while the handle
 * and name still match. It's a vouch from people you know, not a
 * verified mark.
 */

/** Profile menu → Vouch (Umbrae): choose the audience and vouch. */
export function VouchDialog(props: {profile: ProfileDetailed; onClose: () => void}) {
  const id = createUniqueId()
  const choices = () => audienceChoices()
  const [audience, setAudience] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const chosen = () => audience() ?? choices()[0]?.value
  const go = async () => {
    const a = chosen()
    if (!a || busy()) return
    setBusy(true)
    try {
      await vouchFor({did: props.profile.did, handle: props.profile.handle, displayName: props.profile.displayName}, a)
      showMessage('Vouched in Umbrae')
      props.onClose()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'That didn’t work. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      open
      onClose={props.onClose}
      title={`Vouch for @${props.profile.handle}?`}
      description="People in the audience you choose will see that you vouch for this account, while its handle and display name stay as they are now."
    >
      <div class="form-field">
        <label for={`${id}-a`} class="form-label">
          Who sees it
        </label>
        <span class="form-select-wrap">
          <select id={`${id}-a`} class="form-select" value={chosen() ?? ''} onChange={(e) => setAudience(e.currentTarget.value)}>
            <For each={choices()}>{(c) => <option value={c.value}>{c.label}</option>}</For>
          </select>
        </span>
      </div>
      <div class="dialog-actions">
        <button type="button" class="btn" onClick={props.onClose}>
          Cancel
        </button>
        <button type="button" class="btn primary" aria-disabled={!chosen() || busy()} aria-busy={busy()} onClick={() => void go()}>
          Vouch
        </button>
      </div>
    </Dialog>
  )
}

/** "Vouched for by …" on a profile, from vouches you may see. Yours can be taken back. */
export function VouchLine(props: {profile: ProfileDetailed}) {
  const me = () => getCurrentClients()?.did
  const [vouches, {refetch}] = createResource(
    () => (umbraeReadable() ? {did: props.profile.did, handle: props.profile.handle, displayName: props.profile.displayName, v: umbraeRecordsVersion()} : undefined),
    (s) => vouchesFor(s).catch(() => []),
  )
  const remove = async (uri: string) => {
    try {
      await removeUmbraeRecord(uri)
      showMessage('Vouch removed')
      void refetch()
    } catch (e) {
      showError(e instanceof Error ? e.message : 'That didn’t work. Try again.')
    }
  }
  return (
    <Show when={vouches()?.length}>
      <p class="umbrae-vouches">
        <span>Vouched for by </span>
        <For each={vouches()}>
          {(v, i) => (
            <>
              {i() > 0 ? ', ' : ''}
              <a href={profilePath(v.creator.did)}>@{v.creator.handle}</a>
              <Show when={v.creator.did === me()}>
                {' '}
                <button type="button" class="linklike" onClick={() => void remove(v.uri)}>
                  Remove<span class="sr"> your vouch</span>
                </button>
              </Show>
            </>
          )}
        </For>
        <span class="muted"> · Umbrae</span>
      </p>
    </Show>
  )
}
