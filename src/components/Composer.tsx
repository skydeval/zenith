import {nanoid} from 'nanoid'
import {createResource, createSignal, For, onCleanup, onMount, Show, untrack} from 'solid-js'

import {EMPTY_COMPOSE_SPOILERS, replaceComposeSpoilers, setContentWarning, setImageSpoiler} from '#/horizon/media-spoilers/compose-store'
import {chooseComposeVisibility} from '#/horizon/private/composer/state'
import {clearComposerEdit, editRestoreFor, takeStagedOutboxEdit} from '#/horizon/private/outbox'
import {recordHasMedia, recordHasMediaFlags} from '#/horizon/private/outbox/record'
import {mediaDroppedText} from '#/horizon/private/outbox/texts'
import {LANGUAGES_MAP_CODE2} from '#/locale/languages'
import {threadgateRecordToAllowUISetting} from '#/state/queries/threadgate/util'

import {
  type AudienceEntry,
  type ComposeAudience,
  canPostKryphocron,
  chooseVisibility,
  currentVisibility,
  endCompose,
  type ComposeImage,
  type DraftPost,
  imageFromFile,
  listAudiences,
  MAX_IMAGES,
  applyCompose,
  sendCompose as coreSend,
  startCompose,
} from '../horizon/compose'
import {displayName} from '../lib/paths'
import {useApp} from '../state/api-context'
import {type AllowSetting, allowFrom, QUOTES_DISABLED, type ReplyChoice, replyChoice} from '../lib/settings-edits'
import {accountPrefs} from '../state/account-prefs'
import {styleForKey, styleSelection, STYLE_KEYS, STYLE_LABEL, type TextStyle} from '../lib/text-style'
import {provideContextMenu} from '../state/context-menu'
import {openContextMenu} from './ContextMenuHost'
import {deckSlots, insertComposeColumn, startDrag} from '../state/deck'
import {Menu, type MenuItem} from './Menu'
import {closeCompose, composePlace, composer, moveCompose, type ComposeEntry, draftKey, MAX_GRAPHEMES, submitCompose, type Target} from '../state/reply'
import {settings} from '../state/settings'
import {Dialog} from './Dialog'
import {DraftsDialog} from './DraftsDialog'
import {GifPicker} from './GifPicker'
import {deleteDraft, type DraftSummary, restoreDraftVisibility, saveDraft} from '../horizon/drafts'
import type {Gif} from '../horizon/gifs'
import {gifPreviewUrl} from '../horizon/gifs'
import {createVideoState, processVideo, type VideoState, videoReducer} from '#/view/com/composer/state/video'
import {getVideoMetadata} from '#/view/com/composer/videos/metadata'
import {i18n} from '../../shims/lingui-core'

/* the shared video telemetry, not sent from this client: every report is a no-op. */
const NO_TELEMETRY = new Proxy({}, {get: () => () => {}})
const VIDEO_TYPES = 'video/mp4,video/mpeg,video/webm,video/quicktime,image/gif'
import {InteractionForm} from './InteractionForm'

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
 * One editor in the compose column: a new post, a reply or a quote. Several
 * can be open, one under another. A member also chooses who can see the
 * post, Public or Kryphocron, and for kryphocron the audience. Each editor
 * keeps its own choice; the shared compose store, which a send reads, is
 * given this editor's compose right before it sends or changes the choice,
 * and while any send is going no other editor sends or changes it. A reply
 * to a kryphocron post is locked to kryphocron under the parent's audience.
 */
const STYLES: TextStyle[] = ['bold', 'italic', 'underline', 'strike']
const STYLE_GLYPH: Record<TextStyle, string> = {bold: 'B', italic: 'I', underline: 'U', strike: 'S'}

export function ComposeEditor(props: {entry: ComposeEntry}) {
  const {bridge} = useApp()
  const uid = props.entry.id
  const target = () => props.entry.target
  const [error, setError] = createSignal<string | undefined>(props.entry.error)
  let field: HTMLTextAreaElement | undefined
  const [text, setText] = createSignal('')
  const [images, setImages] = createSignal<ComposeImage[]>([])
  /* A GIF in the first post, in place of images, with its alt text. */
  const [gif, setGif] = createSignal<{gif: Gif; alt: string}>()
  const [pickingGif, setPickingGif] = createSignal(false)
  /* Saved drafts: the one being edited, the list, and the shared "Save draft?" before opening the list. */
  const [draftId, setDraftId] = createSignal<string>()
  const [draftsOpen, setDraftsOpen] = createSignal(false)
  const [askSave, setAskSave] = createSignal(false)
  const [savingDraft, setSavingDraft] = createSignal(false)
  const [draftNote, setDraftNote] = createSignal<string>()
  const DRAFT_MAX = 1000
  /* A video in the first post, through the shared pipeline: compress, upload, process. */
  const [video, setVideo] = createSignal<VideoState>()
  const videoDone = () => video()?.status === 'done'
  const videoBusy = () => !!video() && !videoDone() && video()!.status !== 'error'
  const addVideo = async (file: File | undefined) => {
    if (!file) return
    try {
      const asset = await getVideoMetadata(file)
      const abort = new AbortController()
      setVideo(createVideoState(asset, abort, NO_TELEMETRY))
      const c = bridge.clients
      void processVideo(
        asset,
        (action) => setVideo((cur) => (cur && cur.abortController.signal === action.signal ? videoReducer(cur, action) : cur)),
        c.pdsClient,
        (c as {pdsUrl?: string}).pdsUrl ?? '',
        abort.signal,
        i18n,
        NO_TELEMETRY,
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const removeVideo = () => {
    video()?.abortController.abort()
    setVideo(undefined)
  }
  const videoStatus = () => {
    const v = video()
    if (!v) return ''
    const pct = `${Math.round((v.progress ?? 0) * 100)}%`
    switch (v.status) {
      case 'compressing':
        return `Compressing video… ${pct}`
      case 'uploading':
        return `Uploading video… ${pct}`
      case 'processing':
        return 'Processing video…'
      case 'done':
        return 'Video ready'
      default:
        return v.error ?? 'The video could not be added.'
    }
  }
  const [vis, setVis] = createSignal(currentVisibility())
  /* The thread's other posts, its first post's id (keys its content warning), and the choices beyond text. */
  const [firstId, setFirstId] = createSignal(nanoid())
  const [more, setMore] = createSignal<DraftPost[]>([])
  const [spoilered, setSpoilered] = createSignal(new Set<string>(), {equals: false})
  const [cw, setCw] = createSignal<string>()
  const [labels, setLabels] = createSignal<string[]>([])
  const [lang, setLang] = createSignal(settings.languages.postLanguage)
  const [gate, setGate] = createSignal<ReplyChoice>()
  const [quotes, setQuotes] = createSignal<boolean>()
  const [gateOpen, setGateOpen] = createSignal(false)
  const defaultGate = () => {
    const pi = accountPrefs()?.postInteractionSettings as {threadgateAllowRules?: unknown[]; postgateEmbeddingRules?: Array<{$type: string}>} | undefined
    return {
      reply: replyChoice(threadgateRecordToAllowUISetting({$type: 'app.bsky.feed.threadgate', post: '', createdAt: '', allow: pi?.threadgateAllowRules}) as AllowSetting[]),
      quotes: !(pi?.postgateEmbeddingRules ?? []).some((r) => r.$type === QUOTES_DISABLED),
    }
  }
  const gateLabel = () => {
    const g = gate() ?? defaultGate().reply
    const q = quotes() ?? defaultGate().quotes
    const who = g.mode === 'everybody' ? 'Anyone can interact' : g.mode === 'nobody' ? 'Replies disabled' : 'Some people can reply'
    return q ? who : `${who}, quotes off`
  }
  let activeField: HTMLTextAreaElement | undefined
  /* Accessibility setting: "Require alt text before posting". */
  const missingAlt = () =>
    settings.requireAltText && (images().some((i) => !i.alt.trim()) || (!!gif() && !gif()!.alt.trim()) || (!!video() && !video()!.altText.trim()))
  const missingAltAll = () => missingAlt() || (settings.requireAltText && more().some((p) => p.images.some((i) => !i.alt.trim())))
  const moreOk = () => more().every((p) => (p.text.trim() || p.images.length) && MAX_GRAPHEMES - graphemes(p.text) >= 0)
  const canSend = () =>
    (!!text().trim() || images().length > 0 || !!gif() || videoDone()) && !videoBusy() && video()?.status !== 'error' && left() >= 0 && !missingAltAll() && moreOk()

  const draftPosts = () => [{text: text(), labels: labels()}, ...more().map((p) => ({text: p.text, labels: p.labels}))]
  const canSaveDraft = () => draftPosts().some((p) => p.text.trim()) && draftPosts().every((p) => p.text.length <= DRAFT_MAX)
  const showDraftNote = (note: string) => {
    setDraftNote(note)
    setTimeout(() => setDraftNote(undefined), 3000)
  }
  const doSaveDraft = async () => {
    const t = target()
    if (savingDraft()) return false
    setSavingDraft(true)
    try {
      const g = gate()
      const id = await saveDraft(bridge, {
        posts: draftPosts(),
        threadgateAllow: t.replyTo || !g ? undefined : (allowFrom(g) as unknown[]),
        quotesOff: !t.replyTo && quotes() === false,
        id: draftId(),
      })
      setDraftId(id)
      showDraftNote('Draft saved')
      return true
    } catch {
      setError('Couldn’t save the draft. Please try again.')
      return false
    } finally {
      setSavingDraft(false)
    }
  }
  const openDraft = (d: DraftSummary) => {
    setDraftsOpen(false)
    const [first, ...rest] = d.posts
    setText(first?.text ?? '')
    setLabels(first?.labels ?? [])
    setMore(rest.map((p) => ({id: nanoid(), text: p.text, images: [], labels: p.labels})))
    setImages([])
    setGif(undefined)
    setDraftId(d.id)
    restoreDraftVisibility(d.id)
    setVis(currentVisibility())
    requestAnimationFrame(() => field?.focus())
  }
  const openDrafts = () => {
    if (draftPosts().some((p) => p.text.trim())) setAskSave(true)
    else setDraftsOpen(true)
  }

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return
    const room = MAX_IMAGES - images().length
    const picked = [...files].filter((f) => f.type.startsWith('image/')).slice(0, room)
    try {
      const read = await Promise.all(picked.map(imageFromFile))
      setImages((prev) => [...prev, ...read])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
    if (files.length > room) setError(`Posts can have up to ${MAX_IMAGES} images.`)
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
    () => (member() ? true : undefined),
    () => listAudiences(bridge).catch(() => [] as AudienceEntry[]),
  )
  const lists = () => (audiences.error ? [] : (audiences() ?? []).filter((a) => a.mode === 'list' && a.name))

  /*
   * Edit from Unsent: the composer that opens next takes the staged entry
   * and restores its posts and who can see it
   * (text only; images and video need adding again). the shared post() reads
   * the entry's id at the press, so it replaces the old entry. The id is let
   * go when the composer closes unsent, or once a send has settled.
   */
  let editing = false
  let sending = false
  let opens = 0
  /* Set up once, for this editor's compose. */
  onMount(() => {
    const t = target()
    opens++
    const editId = takeStagedOutboxEdit()
    const restore = editId ? editRestoreFor(editId) : undefined
    if (editId && !restore) clearComposerEdit()
    editing = !!restore
    setText(composer.drafts.get(draftKey(t)) ?? '')
    setLang(settings.languages.postLanguage)
    if (restore) {
      const [first, ...rest] = restore.record.posts
      setText(first?.text ?? '')
      setLabels(first?.labels ?? [])
      setMore(rest.map((p) => ({id: nanoid(), text: p.text, images: [], labels: p.labels})))
      if (recordHasMedia(restore.record)) setError(mediaDroppedText(recordHasMediaFlags(restore.record)))
    }
    const r = restore?.record
    /* The store starts this compose's defaults; this editor keeps its own copy from there. */
    void startCompose(bridge, t)
      .catch(() => undefined)
      .then(() => {
        if (r) chooseComposeVisibility({visibility: r.visibility, audience: r.audience})
        setVis(currentVisibility())
      })
    setVis(currentVisibility())
    requestAnimationFrame(() => field?.focus())
  })
  onCleanup(() => {
    untrack(video)?.abortController.abort()
    if (editing && !sending) clearComposerEdit()
  })

  const keepDraft = () => {
    if (text().trim()) composer.drafts.set(draftKey(target()), text())
  }

  /* Change who can see this post: from this editor's own choice, never another editor's. */
  const choose = (change: Parameters<typeof chooseVisibility>[0]) => {
    if (composer.sending()) return
    applyCompose(target(), vis())
    chooseVisibility(change)
    setVis(currentVisibility())
  }

  const send = (e: SubmitEvent) => {
    e.preventDefault()
    const t = target()
    if (!canSend() || composer.sending()) return
    const attached = images()
    if (isKryph() && vis().audience.kind === 'unpicked') {
      setError('Choose who can see this post.')
      return
    }
    const c = bridge.clients
    /* the shared store gets this editor's compose, and nothing else may change it until this send is through. */
    applyCompose(t, vis())
    composer.setSending(true)
    sending = true
    const wasEditing = editing
    const atOpen = opens
    editing = false
    /* A draft that was posted is deleted, as the shared cleanup does. */
    const postedDraft = draftId()
    void submitCompose(
      {
        clients: {did: c.did, appviewClient: c.appviewClient},
        canKryphocron: member(),
        composeIsKryphocron: () => currentVisibility().visibility === 'private',
        send: (target: Target, body: string) => {
          /* the shared compose store carries the content warning and image spoiler flags into post(). */
          replaceComposeSpoilers(EMPTY_COMPOSE_SPOILERS)
          if (cw() !== undefined) setContentWarning(firstId(), cw()!)
          for (const id of spoilered()) setImageSpoiler(id, true)
          const imageLabels = labels()
          return coreSend(bridge, target, body, (s) => composer.setState(s), attached, {
            firstId: firstId(),
            firstLabels: attached.length ? imageLabels : [],
            firstGif: gif(),
            firstVideo: videoDone() ? video() : undefined,
            more: more().map((p) => ({...p, labels: p.images.length ? imageLabels : []})),
            threadgate: t.replyTo || !gate() ? undefined : (allowFrom(gate()!) as unknown[]),
            quotes: t.replyTo ? undefined : quotes(),
            langs: lang() ? lang().split(',').filter(Boolean) : undefined,
          })
        },
      },
      t,
      text(),
      uid,
    )
      .then((ok) => {
        if (ok && postedDraft) void deleteDraft(bridge, postedDraft).catch(() => {})
      })
      .finally(() => {
        composer.setSending(false)
        /* Only if no other composer has opened since (it took its own edit). */
        if (wasEditing && opens === atOpen) clearComposerEdit()
      })
  }

  const title = () => {
    const t = target()
    if (t?.replyTo) return `Reply to ${displayName(t.replyTo.author)}`
    if (t?.quote) return `Quote ${displayName(t.quote.author)}`
    return 'New post'
  }

  /* Leaving: the text is kept as a draft for that post, and this editor closes. */
  const cancel = () => {
    keepDraft()
    endCompose()
    closeCompose(uid)
  }

  /* Bold, italic, underline or strikethrough on the selected text, as text the post itself carries (lib/text-style.ts). */
  const applyStyle = (ta: HTMLTextAreaElement, style: TextStyle) => {
    const r = styleSelection(ta.value, ta.selectionStart, ta.selectionEnd, style)
    if (r.value === ta.value) return
    ta.value = r.value
    ta.dispatchEvent(new Event('input', {bubbles: true}))
    ta.focus()
    ta.setSelectionRange(r.start, r.end)
  }
  /* A right-click on selected post text offers the four styles. */
  const styleMenu = (el: HTMLTextAreaElement) =>
    onCleanup(
      provideContextMenu(el, (x, y) =>
        el.selectionStart !== el.selectionEnd &&
        openContextMenu({
          x,
          y,
          from: el,
          label: 'Text style',
          items: STYLES.map((st) => ({label: `${STYLE_LABEL[st]}  (${STYLE_KEYS[st]})`, onSelect: () => applyStyle(el, st)})),
        }),
      ),
    )

  /* Where a drag let go: another place in a compose column, or any other column (this post then gets a column of its own there). */
  const dropAt = (to: number, _x: number, y: number) => {
    const slot = deckSlots()[to]
    if (!slot) return
    if (slot.kind === 'compose') {
      const others = [...document.querySelectorAll<HTMLElement>(`[data-box-id="${slot.id}"] .compose-stack > [data-compose-id]`)].filter(
        (li) => li.dataset.composeId !== uid,
      )
      moveCompose(uid, slot.id, others.filter((li) => {
        const r = li.getBoundingClientRect()
        return r.top + r.height / 2 < y
      }).length)
    } else moveCompose(uid, insertComposeColumn(to), 0)
  }
  /* The same moves for the keyboard (and touch). */
  const moveItems = (): MenuItem[] => {
    const p = composePlace(uid)
    if (!p) return []
    const colAt = deckSlots().findIndex((s) => s.id === p.col)
    return [
      {label: 'Move up', hidden: p.index === 0, onSelect: () => moveCompose(uid, p.col, p.index - 1)},
      {label: 'Move down', hidden: p.index >= p.count - 1, onSelect: () => moveCompose(uid, p.col, p.index + 1)},
      {label: 'Move to a column of its own', hidden: p.count < 2, onSelect: () => moveCompose(uid, insertComposeColumn(colAt + 1), 0)},
    ]
  }

  const t = target
  return (
          <form
            onSubmit={send}
            class="composer-form"
            aria-labelledby={`${uid}-compose-title`}
            onKeyDown={(e) => {
              /* Cmd or Ctrl + Enter posts. */
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                e.currentTarget.requestSubmit()
                return
              }
              /* Ctrl+B, I, U, Shift+X style the selected post text. */
              const style = styleForKey(e)
              const ta = e.target as HTMLElement
              if (style && ta instanceof HTMLTextAreaElement && ta.dataset.styleMenu !== undefined) {
                e.preventDefault()
                applyStyle(ta, style)
              }
            }}
          >
            <div class="compose-head">
              {/* The title is the editor's handle: drag it within the column or onto another. */}
              <h2 id={`${uid}-compose-title`} class="composer-title" onPointerDown={(e) => startDrag(e, {drop: dropAt}, title())}>
                {title()}
              </h2>
              <Menu label={`Move ${title()}`} items={moveItems()} class="compose-move" />
            </div>
            <Show when={t().replyTo ?? t().quote}>
              {(p) => (
                <blockquote class="composer-parent">
                  <span class="composer-parent-name">@{p().author.handle}</span>
                  <span class="composer-parent-text">{p().record.text}</span>
                </blockquote>
              )}
            </Show>
            <label for={`${uid}-compose-text`} class="sr">
              {t().replyTo ? 'Your reply' : 'Your post'}
            </label>
            <div class="style-bar" role="toolbar" aria-label="Text style" aria-controls={`${uid}-compose-text`}>
              <For each={STYLES}>
                {(st) => (
                  <button
                    type="button"
                    class={`style-btn style-${st}`}
                    aria-label={`${STYLE_LABEL[st]} (${STYLE_KEYS[st]})`}
                    title={`${STYLE_LABEL[st]} (${STYLE_KEYS[st]})`}
                    /* Pressing keeps the text box's selection; the style goes on what's selected there. */
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyStyle(activeField ?? field!, st)}
                  >
                    <span aria-hidden="true">{STYLE_GLYPH[st]}</span>
                  </button>
                )}
              </For>
            </div>
            <textarea
              ref={(el) => {
                field = el
                styleMenu(el)
              }}
              data-style-menu
              id={`${uid}-compose-text`}
              rows={5}
              placeholder={t().replyTo ? 'Write your reply' : 'What’s up?'}
              value={text()}
              onInput={(e) => setText(e.currentTarget.value)}
              onFocus={(e) => (activeField = e.currentTarget)}
              aria-describedby={error() ? `${uid}-compose-error ${uid}-compose-count` : `${uid}-compose-count`}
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
                      <label class="compose-spoiler-check">
                        <input
                          type="checkbox"
                          checked={spoilered().has(img.source.id)}
                          onChange={(e) => setSpoilered((s) => (e.currentTarget.checked ? s.add(img.source.id) : s.delete(img.source.id), s))}
                        />
                        <span>Mark image {i() + 1} as a spoiler</span>
                      </label>
                      <button type="button" class="btn" onClick={() => removeImage(img.source.id)}>
                        Remove image {i() + 1}
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <Show when={gif()}>
              {(g) => (
                <div class="compose-image compose-gif">
                  <img src={gifPreviewUrl(g().gif.media_formats.tinygif.url)} alt="" />
                  <label for={`${uid}-alt-gif`} class="compose-alt-label">
                    Alt text for the GIF
                  </label>
                  <textarea
                    id={`${uid}-alt-gif`}
                    rows={2}
                    maxLength={2000}
                    value={g().alt}
                    placeholder={g().gif.content_description || g().gif.title || 'Describe the GIF'}
                    onInput={(e) => {
                      const alt = e.currentTarget.value
                      setGif((cur) => (cur ? {...cur, alt} : cur))
                    }}
                  />
                  <button type="button" class="btn" onClick={() => setGif(undefined)}>
                    Remove GIF
                  </button>
                </div>
              )}
            </Show>
            <Show when={video()}>
              {(v) => (
                <div class="compose-image compose-video">
                  <video src={v().asset?.uri} muted playsinline preload="metadata" aria-hidden="true" />
                  <p class="muted" role="status" aria-live="polite">
                    {videoStatus()}
                  </p>
                  <Show when={v().status === 'compressing' || v().status === 'uploading'}>
                    <progress max="1" value={v().progress} aria-label={videoStatus()} />
                  </Show>
                  <label for={`${uid}-alt-video`} class="compose-alt-label">
                    Alt text for the video
                  </label>
                  <textarea
                    id={`${uid}-alt-video`}
                    rows={2}
                    maxLength={2000}
                    value={v().altText}
                    placeholder="Describe the video for people who can’t see it"
                    onInput={(e) => {
                      const altText = e.currentTarget.value
                      setVideo((cur) => (cur ? videoReducer(cur, {type: 'update_alt_text', altText, signal: cur.abortController.signal}) : cur))
                    }}
                  />
                  <button type="button" class="btn" onClick={removeVideo}>
                    Remove video
                  </button>
                </div>
              )}
            </Show>
            <Show when={cw() !== undefined}>
              <label for={`${uid}-compose-cw`} class="field-label">
                Content warning
              </label>
              <input
                id={`${uid}-compose-cw`}
                class="input"
                maxLength={100}
                placeholder="What should readers know first?"
                value={cw()}
                onInput={(e) => setCw(e.currentTarget.value)}
              />
            </Show>
            <For each={more()}>
              {(p, i) => (
                <fieldset class="compose-more">
                  <legend>Post {i() + 2} of the thread</legend>
                  <label for={`compose-more-${p.id}`} class="sr">
                    Post {i() + 2}
                  </label>
                  <textarea
                    ref={styleMenu}
                    data-style-menu
                    id={`compose-more-${p.id}`}
                    rows={3}
                    value={p.text}
                    onFocus={(e) => (activeField = e.currentTarget)}
                    onInput={(e) => {
                      const v = e.currentTarget.value
                      setMore((all) => all.map((x) => (x.id === p.id ? {...x, text: v} : x)))
                    }}
                  />
                  <div class="composer-row">
                    <span class="chars" classList={{over: MAX_GRAPHEMES - graphemes(p.text) < 0}}>
                      {MAX_GRAPHEMES - graphemes(p.text)}
                      <span class="sr"> characters left in post {i() + 2}</span>
                    </span>
                    <button type="button" class="btn" onClick={() => setMore((all) => all.filter((x) => x.id !== p.id))}>
                      Remove post {i() + 2}
                    </button>
                  </div>
                </fieldset>
              )}
            </For>
            <div class="compose-tools" role="toolbar" aria-label="Post options">
              <button type="button" class="btn" onClick={openDrafts}>
                Drafts
              </button>
              <button
                type="button"
                class="btn"
                disabled={!canSaveDraft() || savingDraft()}
                title={draftPosts().some((p) => p.text.length > DRAFT_MAX) ? 'You can only save drafts up to 1000 characters.' : undefined}
                onClick={() => void doSaveDraft()}
              >
                {savingDraft() ? 'Saving…' : draftId() ? 'Save changes' : 'Save draft'}
              </button>
              <Show when={draftNote()}>
                <span class="muted" role="status">
                  {draftNote()}
                </span>
              </Show>
              <Show when={draftsOpen()}>
                <DraftsDialog onOpen={openDraft} onClose={() => setDraftsOpen(false)} />
              </Show>
              <Show when={askSave()}>
                <Dialog
                  open
                  onClose={() => setAskSave(false)}
                  title={canSaveDraft() ? (draftId() ? 'Save changes?' : 'Save draft?') : 'Discard draft?'}
                  description={
                    canSaveDraft()
                      ? draftId()
                        ? 'You have unsaved changes. Would you like to save them before viewing your drafts?'
                        : 'Would you like to save this as a draft before viewing your drafts?'
                      : 'You can only save drafts up to 1000 characters. Would you like to discard this post before viewing your drafts?'
                  }
                >
                  <div class="dialog-actions">
                    <Show when={canSaveDraft()}>
                      <button
                        type="button"
                        class="btn primary"
                        onClick={() =>
                          void doSaveDraft().then((ok) => {
                            if (!ok) return
                            setAskSave(false)
                            setDraftsOpen(true)
                          })
                        }
                      >
                        {draftId() ? 'Save changes' : 'Save draft'}
                      </button>
                    </Show>
                    <button type="button" class="btn" onClick={() => setAskSave(false)}>
                      Keep editing
                    </button>
                    <button
                      type="button"
                      class="btn danger"
                      onClick={() => {
                        setAskSave(false)
                        setDraftsOpen(true)
                      }}
                    >
                      Discard
                    </button>
                  </div>
                </Dialog>
              </Show>
              <Show when={!images().length && !gif() && !video()}>
                <button type="button" class="btn" onClick={() => setPickingGif(true)}>
                  Add GIF
                </button>
                <label class="btn" for={`${uid}-compose-video`}>
                  Add video
                </label>
                <input
                  id={`${uid}-compose-video`}
                  class="sr"
                  type="file"
                  accept={VIDEO_TYPES}
                  onChange={(e) => {
                    void addVideo(e.currentTarget.files?.[0])
                    e.currentTarget.value = ''
                  }}
                />
              </Show>
              <Show when={pickingGif()}>
                <GifPicker
                  onClose={() => setPickingGif(false)}
                  onPick={(g) => {
                    setGif({gif: g, alt: ''})
                    setPickingGif(false)
                  }}
                />
              </Show>
              <Show when={images().length < MAX_IMAGES && !gif() && !video()}>
                <label class="btn" for={`${uid}-compose-files`}>
                  Add images
                </label>
                <input
                  id={`${uid}-compose-files`}
                  class="sr"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  onChange={(e) => {
                    void addFiles(e.currentTarget.files)
                    e.currentTarget.value = ''
                  }}
                />
              </Show>
              <button
                type="button"
                class="btn"
                title="Wrap the selected text in a spoiler"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  /* Wraps the selection in || markers; the shared post() writes them as spoiler facets. */
                  const f = activeField ?? field
                  if (!f) return
                  const {selectionStart: a, selectionEnd: b, value} = f
                  const next = `${value.slice(0, a)}||${value.slice(a, b)}||${value.slice(b)}`
                  f.value = next
                  f.dispatchEvent(new Event('input', {bubbles: true}))
                  f.focus()
                  f.setSelectionRange(a + 2, b + 2)
                }}
              >
                Spoiler
              </button>
              <button type="button" class="btn" aria-pressed={cw() !== undefined} onClick={() => setCw(cw() === undefined ? '' : undefined)}>
                Content warning
              </button>
              <Show when={images().length || more().some((p) => p.images.length)}>
                <label class="sr" for={`${uid}-compose-labels`}>
                  Content labels
                </label>
                <select
                  id={`${uid}-compose-labels`}
                  class="select"
                  value={labels()[0] ?? ''}
                  onChange={(e) => setLabels(e.currentTarget.value ? [e.currentTarget.value] : [])}
                >
                  <option value="">No content labels</option>
                  <option value="sexual">Adult: Suggestive</option>
                  <option value="nudity">Adult: Nudity</option>
                  <option value="porn">Adult: Porn</option>
                  <option value="graphic-media">Graphic media</option>
                </select>
              </Show>
              <label class="sr" for={`${uid}-compose-lang`}>
                Post language
              </label>
              <select id={`${uid}-compose-lang`} class="select" value={lang().split(',')[0]} onChange={(e) => setLang(e.currentTarget.value)}>
                <Show when={!LANGUAGES_MAP_CODE2[lang().split(',')[0] ?? '']}>
                  <option value={lang()}>{lang() || 'Language'}</option>
                </Show>
                <For each={[...new Set([lang().split(',')[0]!, ...settings.languages.postLanguageHistory.map((h) => h.split(',')[0]!)])].filter((c) => LANGUAGES_MAP_CODE2[c])}>
                  {(c) => <option value={c}>{LANGUAGES_MAP_CODE2[c]!.name}</option>}
                </For>
              </select>
              <Show when={!t().replyTo}>
                <button type="button" class="btn" aria-haspopup="dialog" onClick={() => setGateOpen(true)}>
                  {gateLabel()}
                </button>
              </Show>
              <button type="button" class="btn" onClick={() => setMore((all) => [...all, {id: nanoid(), text: '', images: []}])}>
                Add another post
              </button>
            </div>
            <Show when={member()}>
              <fieldset class="compose-vis" disabled={vis().locked || composer.sending()}>
                <legend>Who can see</legend>
                <Show
                  when={!vis().locked}
                  fallback={<p class="muted compose-vis-note">Kryphocron, the same audience as the post you’re replying to.</p>}
                >
                  <div class="seg">
                    <label class="seg-opt">
                      <input
                        type="radio"
                        name={`${uid}-vis`}
                        value="public"
                        checked={!isKryph()}
                        onChange={() => choose({visibility: 'public'})}
                      />
                      <span>Public</span>
                    </label>
                    <label class="seg-opt">
                      <input
                        type="radio"
                        name={`${uid}-vis`}
                        value="private"
                        checked={isKryph()}
                        onChange={() => choose({visibility: 'private'})}
                      />
                      <span>Kryphocron</span>
                    </label>
                  </div>
                  <Show when={isKryph()}>
                    <label for={`${uid}-compose-audience`} class="compose-aud-label">
                      Audience
                    </label>
                    <select
                      id={`${uid}-compose-audience`}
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
            <Show when={error()}>
              <p id={`${uid}-compose-error`} class="error" role="alert">
                {error()}
              </p>
            </Show>
            <Dialog open={gateOpen()} onClose={() => setGateOpen(false)} title="Post interaction settings">
              <InteractionForm
                reply={gate() ?? defaultGate().reply}
                onReply={setGate}
                quotes={quotes() ?? defaultGate().quotes}
                onQuotes={setQuotes}
              />
              <div class="dialog-actions">
                <button type="button" class="btn primary" onClick={() => setGateOpen(false)}>
                  Done
                </button>
              </div>
            </Dialog>
            <div class="composer-row">
              <span id={`${uid}-compose-count`} class="chars" classList={{over: left() < 0}}>
                {left()}
                <span class="sr"> characters left</span>
              </span>
              <button type="button" class="btn" onClick={cancel}>
                Cancel
              </button>
              <button type="submit" class="btn primary" disabled={!canSend()}>
                {t().replyTo ? 'Reply' : 'Post'}
              </button>
            </div>
          </form>
  )
}

