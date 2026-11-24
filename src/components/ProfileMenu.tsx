import {type AtUriString, type DidString} from '@atproto/syntax'
import {blockActor, muteActor, unblockActor, unmuteActor} from '@bsky/sdk'
import {useNavigate} from '@solidjs/router'
import {createSignal, Show} from 'solid-js'

import {forgetBlock} from '#/horizon/blocks/state'
import {withAccountMuteNoted} from '#/horizon/mutes/track'
import {toShareUrl} from '#/lib/strings/url-helpers'

import {displayName, readableLink} from '../lib/paths'
import {useApp} from '../state/api-context'
import {isFollowing, toggleFollow} from '../state/follows'
import {showError, showMessage} from '../state/interactions'
import type {ProfileDetailed} from '../types'
import {Dialog} from './Dialog'
import {ListsDialog} from './ListsDialog'
import {Menu, type MenuItem} from './Menu'
import {ReportDialog} from './ReportDialog'
import {openActAs} from '../state/act-as-request'
import {canActAsOthers} from '../state/system-accounts-store'

/*
 * The profile's "More options" menu: copy link,
 * search posts, unfollow, add to lists, show or hide reposts, mute, block,
 * report, and copy the at:// URI or DID. Changes show at once and the
 * profile is read again after each write.
 */
type Viewer = {muted?: boolean; mutedOnlyReposts?: boolean; blocking?: string; blockedBy?: boolean}

export function ProfileMenu(props: {profile: ProfileDetailed; onChanged: () => void}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const navigate = useNavigate()
  const [viewer, setViewer] = createSignal<Viewer>()
  const v = (): Viewer => viewer() ?? ((props.profile.viewer ?? {}) as Viewer)
  const [confirmBlock, setConfirmBlock] = createSignal(false)
  const [confirmLoggedOut, setConfirmLoggedOut] = createSignal(false)
  const [reporting, setReporting] = createSignal(false)
  const [lists, setLists] = createSignal(false)
  const self = () => props.profile.did === c.did
  const who = () => displayName(props.profile)
  const did = () => props.profile.did as DidString

  const copy = (text: string, done: string) =>
    void navigator.clipboard?.writeText(text).then(
      () => showMessage(done),
      () => showError('Couldn’t copy to the clipboard.'),
    )
  const shareLink = () => copy(readableLink(toShareUrl(`/profile/${props.profile.handle}`)), 'Copied to clipboard')
  const loggedOutHidden = () => !self() && !!props.profile.labels?.some((l) => l.val === '!no-unauthenticated')

  const run = async (next: Viewer, write: () => Promise<unknown>, done: string) => {
    const before = v()
    setViewer(next)
    try {
      await write()
      showMessage(done)
      props.onChanged()
    } catch (e) {
      setViewer(before)
      showError(`There was an issue! ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  const toggleMute = () =>
    v().muted
      ? run({...v(), muted: false}, () => withAccountMuteNoted(did(), false, () => c.appviewClient.call(unmuteActor, {actor: did()})), 'Account unmuted')
      : run({...v(), muted: true}, () => withAccountMuteNoted(did(), true, () => c.appviewClient.call(muteActor, {actor: did()})), 'Account muted')
  const toggleReposts = () =>
    v().mutedOnlyReposts
      ? run({...v(), mutedOnlyReposts: false}, () => c.appviewClient.call(unmuteActor, {actor: did()}), 'Reposts will be shown in feeds')
      : run({...v(), mutedOnlyReposts: true}, () => c.appviewClient.call(muteActor, {actor: did(), onlyReposts: true}), 'Reposts will be hidden in feeds')
  const toggleBlock = () => {
    const uri = v().blocking
    if (uri) {
      return run(
        {...v(), blocking: undefined},
        async () => {
          /* prism's cached copy of this block no longer applies. */
          forgetBlock(c.did, props.profile.did)
          await c.pdsClient.call(unblockActor, uri as AtUriString)
        },
        'Account unblocked',
      )
    }
    return run({...v(), blocking: 'pending'}, () => c.pdsClient.call(blockActor, {did: did()}), 'Account blocked')
  }

  const items = (): MenuItem[] => [
    {label: 'Copy link to profile', onSelect: () => (loggedOutHidden() ? setConfirmLoggedOut(true) : shareLink())},
    {label: 'Search posts', onSelect: () => navigate(`/search?q=${encodeURIComponent(`from:${props.profile.handle}`)}`)},
    'divider',
    {needsAccount: true, label: 'Unfollow account', hidden: self() || !isFollowing(props.profile), onSelect: () => toggleFollow(c.pdsClient, props.profile)},
    /* Act as: this account's system accounts follow as themselves. */
    {needsAccount: true, label: 'Follow as…', hidden: self() || !canActAsOthers(c.did, props.profile.did), onSelect: () => openActAs({kind: 'follow', profile: {did: props.profile.did, handle: props.profile.handle}})},
    {needsAccount: true, label: 'Add to lists', hidden: self(), onSelect: () => setLists(true)},
    {needsAccount: true, label: v().mutedOnlyReposts ? 'Show reposts' : 'Hide reposts', hidden: self() || !!v().blocking, onSelect: () => void toggleReposts()},
    {needsAccount: true, label: v().muted ? 'Unmute account' : 'Mute account', hidden: self() || !!v().blocking, onSelect: () => void toggleMute()},
    {needsAccount: true, label: v().blocking ? 'Unblock account' : 'Block account', hidden: self(), danger: !v().blocking, onSelect: () => (v().blocking ? void toggleBlock() : setConfirmBlock(true))},
    {needsAccount: true, label: 'Report account', hidden: self(), danger: true, onSelect: () => setReporting(true)},
    'divider',
    {label: 'Copy at:// URI', onSelect: () => copy(`at://${props.profile.did}`, 'Copied to clipboard')},
    {label: 'Copy DID', onSelect: () => copy(props.profile.did, 'Copied to clipboard')},
  ]

  return (
    <>
      <Menu label="More options" items={items()} />
      <Dialog
        open={confirmBlock()}
        onClose={() => setConfirmBlock(false)}
        title="Block account?"
        description="Blocked accounts cannot reply in your threads, mention you, or otherwise interact with you."
      >
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setConfirmBlock(false)}>
            Cancel
          </button>
          <button
            type="button"
            class="btn danger"
            onClick={() => {
              setConfirmBlock(false)
              void toggleBlock()
            }}
          >
            Block
          </button>
        </div>
      </Dialog>
      <Dialog
        open={confirmLoggedOut()}
        onClose={() => setConfirmLoggedOut(false)}
        title="Note about sharing"
        description="This profile is only visible to logged-in users. It won't be visible to people who aren't signed in."
      >
        <div class="dialog-actions">
          <button type="button" class="btn" onClick={() => setConfirmLoggedOut(false)}>
            Cancel
          </button>
          <button
            type="button"
            class="btn primary"
            onClick={() => {
              setConfirmLoggedOut(false)
              shareLink()
            }}
          >
            Copy link
          </button>
        </div>
      </Dialog>
      <Show when={reporting()}>
        <ReportDialog subject={{type: 'account', did: props.profile.did}} label={`Report ${who()}`} open onClose={() => setReporting(false)} />
      </Show>
      <Show when={lists()}>
        <ListsDialog profile={props.profile} open onClose={() => setLists(false)} />
      </Show>
    </>
  )
}
