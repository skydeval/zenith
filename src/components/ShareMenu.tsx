import {useNavigate} from '@solidjs/router'
import {createResource, createSignal, For, Show} from 'solid-js'

import {hidesBlueskyShare} from '#/horizon/private/uri'
import {toBskyAppUrl, toShareUrl} from '#/lib/strings/url-helpers'

import {convoTitle, convoWith, listConvos} from '../horizon/chat'
import {searchPeople} from '../horizon/extras'
import {type ColorMode, embedSnippet} from '../lib/embed-snippet'
import {displayName, postPath, readableLink} from '../lib/paths'
import {fullDate} from '../lib/time'
import {useApp} from '../state/api-context'
import {showError, showMessage} from '../state/interactions'
import type {PostView} from '../types'
import {Avatar} from './Avatar'
import {Dialog} from './Dialog'
import {Menu, type MenuItem} from './Menu'

/*
 * A post's share menu, as the shared web ShareMenuItems: copy the link, copy
 * its bsky.app link, send it in a chat, embed it on a website. A kryphocron
 * post can only be linked (no one else's app can open it), and a post its
 * author keeps from signed-out readers can't be embedded.
 */
export function ShareMenu(props: {post: PostView}) {
  const [chatting, setChatting] = createSignal(false)
  const [embedding, setEmbedding] = createSignal(false)
  const path = () => postPath(props.post.uri)
  const signedInOnly = () => !!props.post.author.labels?.some((l) => l.val === '!no-unauthenticated')
  const copy = (text: string) => void navigator.clipboard?.writeText(text).then(() => showMessage('Copied to clipboard'))
  const items = (): MenuItem[] => [
    {label: 'Copy link to post', onSelect: () => copy(readableLink(toShareUrl(path())))},
    {label: 'Copy bsky.app link to post', hidden: hidesBlueskyShare(props.post.uri), onSelect: () => copy(readableLink(toBskyAppUrl(path())))},
    {label: 'Send via chat', hidden: hidesBlueskyShare(props.post.uri), onSelect: () => setChatting(true)},
    {label: 'Embed post', hidden: hidesBlueskyShare(props.post.uri) || signedInOnly(), onSelect: () => setEmbedding(true)},
  ]
  return (
    <>
      <Menu
        label="Share"
        items={items()}
        class="share-menu"
        button={
          <svg class="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 4v11M7 9l5-5 5 5M5 14v5h14v-5" />
          </svg>
        }
      />
      <Show when={chatting()}>
        <SendViaChat post={props.post} onClose={() => setChatting(false)} />
      </Show>
      <Show when={embedding()}>
        <EmbedPost post={props.post} onClose={() => setEmbedding(false)} />
      </Show>
    </>
  )
}

/** the shared SendViaChatDialog: pick a recent chat or anyone who takes your messages. */
function SendViaChat(props: {post: PostView; onClose: () => void}) {
  const {bridge} = useApp()
  const navigate = useNavigate()
  const me = bridge.clients.did
  const [q, setQ] = createSignal('')
  const [busy, setBusy] = createSignal(false)
  const [recent] = createResource(() => listConvos(bridge, 'accepted').then((r) => r.convos))
  const [people] = createResource(q, (text) => (text.trim() ? searchPeople(bridge, text.trim()).then((r) => r.items) : Promise.resolve([])))
  const open = (convoId: string) => {
    props.onClose()
    navigate(`/messages/${encodeURIComponent(convoId)}?embed=${encodeURIComponent(props.post.uri)}`)
  }
  const openWith = async (did: string) => {
    setBusy(true)
    try {
      open((await convoWith(bridge, did)).id)
    } catch {
      setBusy(false)
      showError('You can’t message this account.')
    }
  }
  return (
    <Dialog open onClose={props.onClose} title="Send post to…">
      <label class="field">
        <span class="sr">Search for someone to send this post to</span>
        <input type="search" placeholder="Search" value={q()} onInput={(e) => setQ(e.currentTarget.value)} autofocus />
      </label>
      <Show
        when={q().trim()}
        fallback={
          <Show when={!recent.loading} fallback={<p class="muted">Loading…</p>}>
            <ul class="pick-list" aria-label="Recent chats">
              <For each={recent.error ? [] : (recent() ?? [])} fallback={<li class="muted">No chats yet.</li>}>
                {(c) => {
                  const other = c.members.find((m) => m.did !== me)
                  return (
                    <li>
                      <button type="button" class="pick-row" disabled={busy()} onClick={() => open(c.id)}>
                        <Show when={other}>{(o) => <Avatar profile={o()} size={32} />}</Show>
                        <span>{convoTitle(c, me)}</span>
                      </button>
                    </li>
                  )
                }}
              </For>
            </ul>
          </Show>
        }
      >
        <ul class="pick-list" aria-label="People">
          <For each={people.error ? [] : (people() ?? [])} fallback={<li class="muted">{people.loading ? 'Searching…' : 'No one found.'}</li>}>
            {(p) => (
              <li>
                <button type="button" class="pick-row" disabled={busy()} onClick={() => void openWith(p.did)}>
                  <Avatar profile={p} size={32} />
                  <span>
                    {displayName(p)} <span class="handle">@{p.handle}</span>
                  </span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <div class="dialog-actions">
        <button type="button" class="btn" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  )
}

/** the shared EmbedDialog: the HTML to paste into a website, with its color theme. */
function EmbedPost(props: {post: PostView; onClose: () => void}) {
  const [mode, setMode] = createSignal<ColorMode>('system')
  const [copied, setCopied] = createSignal(false)
  const snippet = () =>
    embedSnippet({
      uri: props.post.uri,
      cid: props.post.cid,
      text: props.post.record.text,
      langs: (props.post.record as {langs?: string[]}).langs,
      hasEmbed: !!(props.post.record as {embed?: unknown}).embed,
      author: props.post.author,
      date: fullDate(props.post.record.createdAt),
      colorMode: mode(),
      appUrl: toBskyAppUrl,
    })
  const modes: Array<{value: ColorMode; label: string}> = [
    {value: 'system', label: 'System'},
    {value: 'light', label: 'Light'},
    {value: 'dark', label: 'Dark'},
  ]
  return (
    <Dialog
      open
      onClose={props.onClose}
      title="Embed post"
      description="Embed this post in your website. Simply copy the following snippet and paste it into the HTML code of your website."
    >
      <fieldset class="segmented">
        <legend>Color theme</legend>
        <For each={modes}>
          {(m) => (
            <label>
              <input type="radio" name="embed-mode" value={m.value} checked={mode() === m.value} onChange={() => setMode(m.value)} />
              {m.label}
            </label>
          )}
        </For>
      </fieldset>
      <label class="field">
        <span>Embed HTML code</span>
        <textarea readonly rows={5} value={snippet()} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div class="dialog-actions">
        <button type="button" class="btn" onClick={props.onClose}>
          Close
        </button>
        <button
          type="button"
          class="btn primary"
          onClick={() =>
            void navigator.clipboard?.writeText(snippet()).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            })
          }
        >
          {copied() ? 'Copied!' : 'Copy code'}
        </button>
      </div>
      <p class="sr" role="status">
        {copied() ? 'Copied' : ''}
      </p>
    </Dialog>
  )
}
