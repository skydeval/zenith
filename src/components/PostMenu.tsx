import {type AtUriString, type DidString} from '@atproto/syntax'
import {blockActor, muteActor, unmuteActor} from '@bsky/sdk'
import {useNavigate} from '@solidjs/router'
import {createSignal, Show} from 'solid-js'

import {getTranslatorLink} from '#/locale/helpers'
import {withAccountMuteNoted} from '#/horizon/mutes/track'
import {isPrivatePostUri, isPrivateRead} from '#/horizon/private/uri'
import {reportPostCollection} from '#/horizon/report/kryphocron-report'
import {toShareUrl} from '#/lib/strings/url-helpers'

import {displayName, postPath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {showMessage} from '../state/interactions'
import {isPinned, isThreadMuted, removePost, setPinned, setThreadMute} from '../state/post-actions'
import {setSettings, settings} from '../state/settings'
import type {PostView} from '../types'
import {Dialog} from './Dialog'
import {Menu, type MenuItem} from './Menu'
import {ReportDialog} from './ReportDialog'

/*
 * A post's "More options" menu: pin (your own),
 * translate, copy text, copy link, mute thread, mute words, hide for me,
 * mute or block the author, report, copy at:// URI, and delete (your own).
 * Muting a kryphocron thread waits for prism's thread mutes.
 */
export function PostMenu(props: {post: PostView}) {
  const {bridge} = useApp()
  const c = bridge.clients
  const navigate = useNavigate()
  const [confirm, setConfirm] = createSignal<'delete' | 'hide' | 'block'>()
  const [reporting, setReporting] = createSignal(false)
  const p = () => props.post
  const isAuthor = () => p().author.did === c.did
  const rootUri = () => (p().record.reply?.root?.uri as string | undefined) ?? p().uri
  const author = () => displayName(p().author)

  const say = (done: string) => () => showMessage(done)
  const fail = (e: unknown) => showMessage(`There was an issue! ${e instanceof Error ? e.message : String(e)}`)
  const copy = (text: string) => void navigator.clipboard?.writeText(text).then(say('Copied to clipboard'), fail)

  const items = (): MenuItem[] => [
    {
      label: isPinned(p()) ? 'Unpin from profile' : 'Pin to your profile',
      hidden: !isAuthor() || isPrivatePostUri(p().uri),
      onSelect: () => void setPinned(c.pdsClient, p(), !isPinned(p())).then(say(isPinned(p()) ? 'Post pinned' : 'Post unpinned'), fail),
    },
    {
      label: 'Translate',
      hidden: !p().record.text,
      onSelect: () => window.open(getTranslatorLink(p().record.text, settings.languages.primaryLanguage, (p().record as {langs?: string[]}).langs?.[0]), '_blank', 'noopener'),
    },
    {label: 'Copy post text', hidden: !p().record.text, onSelect: () => copy(p().record.text)},
    {label: 'Copy link to post', onSelect: () => copy(toShareUrl(postPath(p().uri)))},
    'divider',
    {
      label: isThreadMuted(p(), rootUri()) ? 'Unmute thread' : 'Mute thread',
      hidden: isPrivateRead(rootUri()),
      onSelect: () => {
        const mute = !isThreadMuted(p(), rootUri())
        void setThreadMute(c.appviewClient, p(), rootUri(), mute).then(
          say(mute ? 'You will no longer receive notifications for this thread' : 'You will now receive notifications for this thread'),
          fail,
        )
      },
    },
    {label: 'Mute words & tags', onSelect: () => navigate('/moderation/muted-words')},
    {label: 'Hide post for me', hidden: isAuthor() || settings.hiddenPosts.includes(p().uri), onSelect: () => setConfirm('hide')},
    'divider',
    {
      label: (p().author.viewer as {muted?: boolean} | undefined)?.muted ? 'Unmute account' : 'Mute account',
      hidden: isAuthor(),
      onSelect: () => {
        const muted = !!(p().author.viewer as {muted?: boolean} | undefined)?.muted
        const did = p().author.did as DidString
        void withAccountMuteNoted(did, !muted, () => c.appviewClient.call(muted ? unmuteActor : muteActor, {actor: did})).then(
          say(muted ? 'Account unmuted' : 'Account muted'),
          fail,
        )
      },
    },
    {label: 'Block account', hidden: isAuthor() || !!p().author.viewer?.blocking, danger: true, onSelect: () => setConfirm('block')},
    {label: 'Report post', hidden: isAuthor(), danger: true, onSelect: () => setReporting(true)},
    {label: 'Copy at:// URI', onSelect: () => copy(p().uri)},
    {label: 'Delete post', hidden: !isAuthor(), danger: true, onSelect: () => setConfirm('delete')},
  ]

  const act = () => {
    const what = confirm()
    setConfirm(undefined)
    if (what === 'delete') void removePost(c.pdsClient, p().uri).then(say('Post deleted'), () => showMessage('Failed to delete post, please try again'))
    if (what === 'hide') {
      setSettings('hiddenPosts', (list) => [...list, p().uri])
      showMessage('Post hidden')
    }
    if (what === 'block') void c.pdsClient.call(blockActor, {did: p().author.did as DidString}).then(say('Account blocked'), fail)
  }
  const TEXT = {
    delete: {title: 'Delete this post?', body: 'If you remove this post, you won’t be able to recover it.', go: 'Delete'},
    hide: {title: 'Hide this post?', body: 'This post will be hidden from feeds and threads. This cannot be undone.', go: 'Hide'},
    block: {title: 'Block account?', body: 'Blocked accounts cannot reply in your threads, mention you, or otherwise interact with you.', go: 'Block'},
  }

  return (
    <>
      <Menu label="Open post options menu" items={items()} class="post-menu" />
      <Show when={confirm()}>
        {(w) => (
          <Dialog open onClose={() => setConfirm(undefined)} title={TEXT[w()].title} description={TEXT[w()].body}>
            <div class="dialog-actions">
              <button type="button" class="btn" onClick={() => setConfirm(undefined)}>
                Cancel
              </button>
              <button type="button" class="btn danger" onClick={act}>
                {TEXT[w()].go}
              </button>
            </div>
          </Dialog>
        )}
      </Show>
      <Show when={reporting()}>
        <ReportDialog
          subject={{type: 'post', uri: p().uri as AtUriString, cid: p().cid, nsid: reportPostCollection(p().uri)}}
          label={`Report post by ${author()}`}
          open
          onClose={() => setReporting(false)}
        />
      </Show>
    </>
  )
}
