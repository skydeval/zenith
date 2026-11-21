import {createEffect, createResource, createSignal, For, Show} from 'solid-js'

import {
  type AudienceEntry,
  type ComposeAudience,
  canPostKryphocron,
  chooseVisibility,
  currentVisibility,
  endCompose,
  type ComposeImage,
  imageFromFile,
  listAudiences,
  MAX_IMAGES,
  sendCompose as coreSend,
  startCompose,
} from '../horizon/compose'
import {displayName} from '../lib/paths'
import {useApp} from '../state/api-context'
import {closeComposer, composer, draftKey, MAX_GRAPHEMES, submitCompose, type Target} from '../state/reply'
import {settings} from '../state/settings'

const segmenter = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : undefined
function graphemes(s: string) {
  return segmenter ? [...segmenter.segment(s)].length : [...s].length
}

const STANDING: Array<{mode: 'everyone' | 'followers' | 'following' | 'nobody'; label: string; detail?: string}> = [
  {mode: 'everyone', label: 'Horizon members', detail: 'Everyone who can see kryphocron posts'},
  {mode: 'followers', label: 'Followers'},
  {mode: 'following', label: 'People you follow'},
  {mode: 'nobody', label: 'Only me'},
]

function audienceValue(a: ComposeAudience): string {
  if (a.kind === 'mode') return `mode:${a.mode}`
  if (a.kind === 'list') return `list:${a.uri}`
  if (a.kind === 'parent') return 'parent'
  return 'unpicked'
}

function parseAudience(v: string): ComposeAudience {
  if (v.startsWith('mode:')) return {kind: 'mode', mode: v.slice(5) as never}
  if (v.startsWith('list:')) return {kind: 'list', uri: v.slice(5)}
  return {kind: 'unpicked'}
}

/*
 * One composer for the whole app, in a native modal <dialog> (focus trap,
 * Escape, focus return built in): new posts, replies and quotes. A member
 * also chooses who can see the post, Public or Kryphocron, and for
 * kryphocron the audience, in the shared compose-visibility store. A reply to
 * a kryphocron post is locked to kryphocron under the parent's audience.
 */
export function Composer() {
  const {bridge} = useApp()
  let dialog: HTMLDialogElement | undefined
  let field: HTMLTextAreaElement | undefined
  const [text, setText] = createSignal('')
  const [images, setImages] = createSignal<ComposeImage[]>([])
  const [vis, setVis] = createSignal(currentVisibility())
  /* Accessibility setting: "Require alt text before posting". */
  const missingAlt = () => settings.requireAltText && images().some((i) => !i.alt.trim())
  const canSend = () => (!!text().trim() || images().length > 0) && left() >= 0 && !missingAlt()

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const room = MAX_IMAGES - images().length
    const picked = [...files].filter((f) => f.type.startsWith('image/')).slice(0, room)
    try {
      const read = await Promise.all(picked.map(imageFromFile))
      setImages((prev) => [...prev, ...read])
    } catch (e) {
      composer.setError(e instanceof Error ? e.message : String(e))
    }
    if (files.length > room) composer.setError(`Posts can have up to ${MAX_IMAGES} images.`)
  }
  const removeImage = (id: string) => {
    const gone = images().find((i) => i.source.id === id)
    if (gone) URL.revokeObjectURL(gone.source.path)
    setImages((prev) => prev.filter((i) => i.source.id !== id))
  }
  const setAlt = (id: string, alt: string) =>
    setImages((prev) => prev.map((i) => (i.source.id === id ? {...i, alt} : i)))
  const left = () => MAX_GRAPHEMES - graphemes(text())
  const member = () => canPostKryphocron(bridge)
  const isKryph = () => vis().visibility === 'private'
  const [audiences] = createResource(
    () => (member() && composer.target() ? true : undefined),
    () => listAudiences(bridge).catch(() => [] as AudienceEntry[]),
  )
  const lists = () => (audiences.error ? [] : (audiences() ?? []).filter((a) => a.mode === 'list' && a.name))

  createEffect(() => {
    const t = composer.target()
    if (!dialog) return
    if (t) {
      setText(composer.drafts.get(draftKey(t)) ?? '')
      setImages([])
      void startCompose(bridge, t).then(() => setVis(currentVisibility()))
      setVis(currentVisibility())
      if (!dialog.open) dialog.showModal()
      requestAnimationFrame(() => field?.focus())
    } else if (dialog.open) {
      dialog.close()
    }
  })

  const keepDraft = () => {
    const t = composer.target()
    if (t && text().trim()) composer.drafts.set(draftKey(t), text())
  }

  const choose = (change: Parameters<typeof chooseVisibility>[0]) => {
    chooseVisibility(change)
    setVis(currentVisibility())
  }

  const send = (e: SubmitEvent) => {
    e.preventDefault()
    const t = composer.target()
    if (!t || !canSend()) return
    const attached = images()
    if (isKryph() && vis().audience.kind === 'unpicked') {
      composer.setError('Choose who can see this post.')
      return
    }
    const c = bridge.clients
    void submitCompose(
      {
        clients: {did: c.did, appviewClient: c.appviewClient},
        canKryphocron: member(),
        composeIsKryphocron: () => currentVisibility().visibility === 'private',
        send: (target: Target, body: string) => coreSend(bridge, target, body, (s) => composer.setState(s), attached),
      },
      t,
      text(),
    )
  }

  const title = () => {
    const t = composer.target()
    if (t?.replyTo) return `Reply to ${displayName(t.replyTo.author)}`
    if (t?.quote) return `Quote ${displayName(t.quote.author)}`
    return 'New post'
  }

  return (
    <dialog
      ref={dialog}
      class="composer-dialog"
      aria-labelledby="compose-title"
      onClose={() => {
        keepDraft()
        endCompose()
        closeComposer()
      }}
    >
      <Show when={composer.target()}>
        {(t) => (
          <form onSubmit={send} class="composer-form">
            <h2 id="compose-title" class="composer-title">
              {title()}
            </h2>
            <Show when={t().replyTo ?? t().quote}>
              {(p) => (
                <blockquote class="composer-parent">
                  <span class="composer-parent-name">@{p().author.handle}</span>
                  <span class="composer-parent-text">{p().record.text}</span>
                </blockquote>
              )}
            </Show>
            <label for="compose-text" class="sr">
              {t().replyTo ? 'Your reply' : 'Your post'}
            </label>
            <textarea
              ref={field}
              id="compose-text"
              rows={5}
              placeholder={t().replyTo ? 'Write your reply' : 'What’s up?'}
              value={text()}
              onInput={(e) => setText(e.currentTarget.value)}
              aria-describedby={composer.error() ? 'compose-error compose-count' : 'compose-count'}
              aria-invalid={left() < 0}
            />
            <Show when={images().length}>
              <ul class="compose-images" aria-label="Attached images">
                <For each={images()}>
                  {(img, i) => (
                    <li class="compose-image">
                      <img src={img.source.path} alt="" />
                      <label for={`alt-${img.source.id}`} class="compose-alt-label">
                        Alt text for image {i() + 1}
                      </label>
                      <textarea
                        id={`alt-${img.source.id}`}
                        rows={2}
                        value={img.alt}
                        placeholder="Describe the image for people who can’t see it"
                        onInput={(e) => setAlt(img.source.id, e.currentTarget.value)}
                      />
                      <button type="button" class="btn" onClick={() => removeImage(img.source.id)}>
                        Remove image {i() + 1}
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <Show when={images().length < MAX_IMAGES}>
              <div class="compose-tools">
                <label class="btn" for="compose-files">
                  Add images
                </label>
                <input
                  id="compose-files"
                  class="sr"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  onChange={(e) => {
                    void addFiles(e.currentTarget.files)
                    e.currentTarget.value = ''
                  }}
                />
              </div>
            </Show>
            <Show when={member()}>
              <fieldset class="compose-vis" disabled={vis().locked}>
                <legend>Who can see</legend>
                <Show
                  when={!vis().locked}
                  fallback={<p class="muted compose-vis-note">Kryphocron, the same audience as the post you’re replying to.</p>}
                >
                  <div class="seg">
                    <label class="seg-opt">
                      <input
                        type="radio"
                        name="compose-vis"
                        value="public"
                        checked={!isKryph()}
                        onChange={() => choose({visibility: 'public'})}
                      />
                      <span>Public</span>
                    </label>
                    <label class="seg-opt">
                      <input
                        type="radio"
                        name="compose-vis"
                        value="private"
                        checked={isKryph()}
                        onChange={() => choose({visibility: 'private'})}
                      />
                      <span>Kryphocron</span>
                    </label>
                  </div>
                  <Show when={isKryph()}>
                    <label for="compose-audience" class="compose-aud-label">
                      Audience
                    </label>
                    <select
                      id="compose-audience"
                      value={audienceValue(vis().audience)}
                      onChange={(e) => choose({audience: parseAudience(e.currentTarget.value)})}
                    >
                      <Show when={vis().audience.kind === 'unpicked'}>
                        <option value="unpicked" disabled>
                          Choose who can see this
                        </option>
                      </Show>
                      <For each={STANDING}>{(s) => <option value={`mode:${s.mode}`}>{s.label}</option>}</For>
                      <For each={lists()}>{(l) => <option value={`list:${l.uri}`}>List: {l.name}</option>}</For>
                    </select>
                  </Show>
                </Show>
              </fieldset>
            </Show>
            <Show when={missingAlt()}>
              <p class="error" role="status">
                One or more images is missing alt text.
              </p>
            </Show>
            <Show when={composer.error()}>
              <p id="compose-error" class="error" role="alert">
                {composer.error()}
              </p>
            </Show>
            <div class="composer-row">
              <span id="compose-count" class="chars" classList={{over: left() < 0}}>
                {left()}
                <span class="sr"> characters left</span>
              </span>
              <button type="button" class="btn" onClick={() => dialog?.close()}>
                Cancel
              </button>
              <button type="submit" class="btn primary" disabled={!canSend()}>
                {t().replyTo ? 'Reply' : 'Post'}
              </button>
            </div>
          </form>
        )}
      </Show>
    </dialog>
  )
}
