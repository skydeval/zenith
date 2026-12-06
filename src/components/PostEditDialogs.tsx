import {createResource, createSignal, createUniqueId, For, Index, onCleanup, Show} from 'solid-js'

import {editTimeLeft, EditError, getPostVersions, recordImages, savePostEdit} from '../horizon/post-edit'
import {useApp} from '../state/api-context'
import {noteEdit} from '../state/post-edits'
import {showMessage} from '../state/interactions'
import {settings} from '../state/settings'
import type {PostView} from '../types'
import {EditToolbar} from './Composer'
import {ComposeField} from './ComposeField'
import {Dialog} from './Dialog'
import {RichText} from './RichText'

const MAX_GRAPHEMES = 300
const graphemes = (t: string) => [...new Intl.Segmenter(undefined, {granularity: 'grapheme'}).segment(t)].length
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`
const when = (iso: string) => new Date(iso).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'})

/*
 * Editing a post of yours, in place of its text (PostCard): the composer's
 * own field, the pictures' alt text under it, and how long is left (once,
 * within five minutes of posting: Bluesky's rules; anything else in the post
 * stays as it is). At zero the edit can't be saved.
 */
export function InlinePostEditor(props: {post: PostView; onDone: () => void}) {
  const {bridge} = useApp()
  const id = createUniqueId()
  const imgs = recordImages(props.post.record as Record<string, unknown>)
  const [text, setText] = createSignal(props.post.record.text ?? '')
  const [alts, setAlts] = createSignal(imgs.map((i) => i.alt ?? ''))
  const startLang = ((props.post.record as {langs?: string[]}).langs ?? []).join(',')
  const [lang, setLang] = createSignal(startLang || settings.languages.postLanguage)
  let field: HTMLTextAreaElement | undefined
  const [left, setLeft] = createSignal(editTimeLeft(props.post, bridge.clients.did))
  const timer = setInterval(() => setLeft(editTimeLeft(props.post, bridge.clients.did)), 1000)
  onCleanup(() => clearInterval(timer))
  const [busy, setBusy] = createSignal(false)
  const [error, setError] = createSignal<string>()
  const thumbs = () => {
    const e = props.post.embed as {images?: {thumb: string}[]; media?: {images?: {thumb: string}[]}} | undefined
    return e?.images ?? e?.media?.images ?? []
  }
  const count = () => graphemes(text().trim())
  const changed = () => text().trim() !== (props.post.record.text ?? '').trim() || alts().some((a, i) => a.trim() !== (imgs[i]?.alt ?? '').trim()) || (!!startLang && lang() !== startLang)
  const canSave = () => !busy() && changed() && left() > 0 && count() <= MAX_GRAPHEMES
  const save = async (e?: Event) => {
    e?.preventDefault()
    if (busy() || !changed()) return
    if (left() <= 0) return void setError('The five minutes to edit this post are up.')
    if (count() > MAX_GRAPHEMES) return void setError(`That's ${count() - MAX_GRAPHEMES} characters too long.`)
    setBusy(true)
    setError(undefined)
    try {
      const done = await savePostEdit(bridge.clients, props.post, {text: text(), alts: alts(), ...(startLang || lang() ? {langs: lang().split(',').filter(Boolean)} : {})})
      noteEdit(props.post.uri, {record: done.record, cid: done.cid, editedAt: new Date().toISOString()})
      showMessage('Post edited')
      props.onDone()
    } catch (err) {
      setError(err instanceof EditError ? err.message : `Couldn’t save the edit: ${err instanceof Error ? err.message : String(err)}`)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      class="post-inline-edit"
      aria-label="Edit post"
      aria-busy={busy()}
      onSubmit={save}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          props.onDone()
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          void save()
        }
      }}
    >
      <label for={`${id}-text`} class="sr">
        The post’s text
      </label>
      <ComposeField id={`${id}-text`} value={text()} onInput={setText} limit={MAX_GRAPHEMES} placeholder="What’s up?" describedBy={`${id}-left`} invalid={count() > MAX_GRAPHEMES} ref={(el) => ((field = el), requestAnimationFrame(() => (el.focus(), el.setSelectionRange(el.value.length, el.value.length))))} />
      <Index each={alts()}>
        {(alt, i) => (
          <div class="post-edit-alt">
            <Show when={thumbs()[i]}>{(t) => <img src={t().thumb} alt="" class="post-edit-thumb" />}</Show>
            <div class="form-field">
              <label for={`${id}-alt-${i}`} class="form-label">
                Alt text for image {i + 1}
              </label>
              <textarea id={`${id}-alt-${i}`} class="cmp-alt-input" rows={2} value={alt()} onInput={(e) => setAlts((a) => a.map((v, j) => (j === i ? e.currentTarget.value : v)))} />
            </div>
          </div>
        )}
      </Index>
      <Show when={error()}>
        <p class="setting-error-inline" role="alert">
          {error()}
        </p>
      </Show>
      <p id={`${id}-left`} class="post-edit-left">
        {left() > 0 ? `Editing · ${clock(left())} left to edit` : 'The time to edit this post is up.'}
      </p>
      {/* The composer's own bar: what an edit can't change is greyed out. */}
      <EditToolbar field={() => field} lang={lang()} onLang={setLang} left={MAX_GRAPHEMES - count()} ring={Math.min(1, count() / MAX_GRAPHEMES)}>
        <button type="button" class="btn" title="Esc" onClick={() => props.onDone()}>
          Cancel
        </button>
        <button type="submit" class="btn primary cmp-post-btn" disabled={!canSave()} aria-disabled={!canSave()}>
          {busy() ? 'Saving…' : 'Save'}
        </button>
      </EditToolbar>
      <p class="sr">Pictures, the reply and the quote stay as they are. Escape cancels; Control and Enter saves.</p>
    </form>
  )
}

/* A post's versions, newest first: what it says now, and what it said before the edit. */
export function EditHistoryDialog(props: {uri: string; onClose: () => void}) {
  const [versions] = createResource(() => props.uri, getPostVersions)
  return (
    <Dialog open onClose={props.onClose} title="Edit history">
      <Show when={!versions.loading} fallback={<p class="muted">Loading…</p>}>
        <Show when={!versions.error} fallback={<p class="setting-error-inline">Couldn’t load the history.</p>}>
          <ol class="post-history">
            <For each={versions() ?? []}>
              {(v, i) => {
                const ed = (v as {editedAt?: string}).editedAt
                return (
                  <li class="post-history-version">
                    <p class="post-history-head">
                      <b>{i() === 0 ? 'Now' : 'Before'}</b>
                      <span class="muted"> · {ed ? `edited ${when(ed)}` : `posted ${when(v.record.createdAt)}`}</span>
                    </p>
                    <RichText text={v.record.text ?? ''} facets={v.record.facets as never} class="post-text" />
                    <For each={recordImages(v.record as Record<string, unknown>).filter((im) => im.alt)}>{(im) => <p class="muted post-history-alt">Alt: {im.alt}</p>}</For>
                  </li>
                )
              }}
            </For>
          </ol>
        </Show>
      </Show>
      <div class="dialog-actions">
        <button type="button" class="btn primary" onClick={props.onClose}>
          Close
        </button>
      </div>
    </Dialog>
  )
}
