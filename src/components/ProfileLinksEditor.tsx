import {createSignal, createUniqueId, For, Show} from 'solid-js'

import {getLinkHost, validateLinkInput} from '#/features/profileLinks/providers'
import {truncateTitle} from '#/features/profileLinks/record'
import {MAX_PROFILE_LINKS, MAX_TITLE_LENGTH, type ProfileLink} from '#/features/profileLinks/types'

import {uploadLinkIcon} from '../horizon/profile-links'
import {useApp} from '../state/api-context'
import {ArrowDownIcon, ArrowUpIcon, TrashIcon} from './Icons'
import {LinkIcon} from './ProfileLinks'

/*
 * Edit profile's links: the list in its order (move up and down, edit,
 * remove) and a form to add one, a URL and an optional name. Changes are
 * kept with the rest of the profile's until Save. Up to ten, https only,
 * no link shorteners, as Bluesky allows.
 */
export function ProfileLinksEditor(props: {links: ProfileLink[]; onChange: (links: ProfileLink[]) => void; loading?: boolean; error?: boolean}) {
  const {bridge} = useApp()
  const id = createUniqueId()
  const [url, setUrl] = createSignal('')
  const [title, setTitle] = createSignal('')
  /* Which link the form is editing, by its place in the list. */
  const [editing, setEditing] = createSignal<number>()
  const [problem, setProblem] = createSignal<string>()
  const [busy, setBusy] = createSignal(false)
  const [said, setSaid] = createSignal('')
  let urlInput: HTMLInputElement | undefined
  let list: HTMLUListElement | undefined

  const nameOf = (l: ProfileLink) => l.title || getLinkHost(l.url)
  const full = () => props.links.length >= MAX_PROFILE_LINKS && editing() === undefined
  const focusRow = (i: number) =>
    queueMicrotask(() => {
      const rows = list?.querySelectorAll<HTMLElement>('.ep-link-row')
      const row = rows?.[Math.min(i, (rows?.length ?? 1) - 1)]
      row ? row.querySelector<HTMLElement>('.ep-link-edit')?.focus() : urlInput?.focus()
    })

  const reset = () => {
    setUrl('')
    setTitle('')
    setEditing(undefined)
    setProblem(undefined)
  }

  const submit = async () => {
    const v = validateLinkInput(url())
    if (v.isEmpty) return setProblem('Enter a link.')
    if (v.isInsecure) return setProblem('Links need to start with https://.')
    if (!v.url) return setProblem('That doesn’t look like a link.')
    if (v.isShortener) return setProblem('Use the full link, not a shortened one.')
    const at = editing()
    if (props.links.some((l, i) => i !== at && validateLinkInput(l.url).url === v.url)) return setProblem('That link is already on your profile.')
    const name = truncateTitle(title().trim()) || undefined
    const was = at === undefined ? undefined : props.links[at]
    setProblem(undefined)
    setBusy(true)
    try {
      /* A new address gets its site's icon (never for a payment link); the same address keeps its own. */
      const keep = was && validateLinkInput(was.url).url === v.url
      const icon = keep ? {icon: was.icon, previewUrl: was.iconUrl} : await uploadLinkIcon(bridge.clients.pdsClient, v.url)
      const link: ProfileLink = {url: v.url, title: name, icon: icon?.icon, iconUrl: icon?.previewUrl, uri: was?.uri, cid: was?.cid}
      if (at === undefined) {
        props.onChange([...props.links, link])
        setSaid(`Added ${name ?? getLinkHost(v.url)}. Save to keep it.`)
        reset()
        focusRow(props.links.length - 1)
      } else {
        props.onChange(props.links.map((l, i) => (i === at ? link : l)))
        setSaid(`Changed ${name ?? getLinkHost(v.url)}.`)
        reset()
        focusRow(at)
      }
    } finally {
      setBusy(false)
    }
  }

  const move = (i: number, by: -1 | 1) => {
    const j = i + by
    if (j < 0 || j >= props.links.length) return
    const next = [...props.links]
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    props.onChange(next)
    setSaid(`Moved ${nameOf(next[j]!)} to place ${j + 1} of ${next.length}.`)
    /* Focus stays on the same move button, or the other one once that end is reached (a disabled button can't hold focus). */
    queueMicrotask(() => {
      const row = list?.querySelectorAll<HTMLElement>('.ep-link-row')[j]
      const same = row?.querySelector<HTMLButtonElement>(by < 0 ? '.ep-link-up' : '.ep-link-down')
      ;(same && !same.disabled ? same : row?.querySelector<HTMLElement>(by < 0 ? '.ep-link-down' : '.ep-link-up'))?.focus()
    })
  }

  const remove = (i: number) => {
    const gone = props.links[i]!
    props.onChange(props.links.filter((_, k) => k !== i))
    if (editing() === i) reset()
    setSaid(`Removed ${nameOf(gone)}.`)
    focusRow(i)
  }

  const edit = (i: number) => {
    const l = props.links[i]!
    setEditing(i)
    setUrl(l.url)
    setTitle(l.title ?? '')
    setProblem(undefined)
    queueMicrotask(() => urlInput?.focus())
  }

  return (
    <fieldset class="ep-section ep-links">
      <legend>Links</legend>
      <p class="muted ep-hint">Up to ten links on your profile: where to support you, your site, anywhere else you are.</p>
      <span class="sr" role="status">
        {said()}
      </span>
      <Show when={!props.loading} fallback={<p class="muted">Loading your links…</p>}>
        <Show when={!props.error} fallback={<p class="ep-warn">Your links couldn’t be loaded, so they can’t be changed right now.</p>}>
          <Show when={props.links.length}>
            <ul ref={list} class="ep-link-list" aria-label="Your links, in order">
              <For each={props.links}>
                {(l, i) => (
                  <li class="ep-link-row" classList={{editing: editing() === i()}}>
                    <LinkIcon link={l} did={bridge.clients.did} />
                    <span class="ep-link-text">
                      <b>{nameOf(l)}</b>
                      <span class="muted">{l.url.replace(/^https:\/\/(www\.)?/, '')}</span>
                    </span>
                    <span class="ep-link-btns">
                      <button type="button" class="btn icon-btn ep-link-up" aria-label={`Move ${nameOf(l)} up`} title="Move up" disabled={i() === 0} onClick={() => move(i(), -1)}>
                        <ArrowUpIcon />
                      </button>
                      <button
                        type="button"
                        class="btn icon-btn ep-link-down"
                        aria-label={`Move ${nameOf(l)} down`}
                        title="Move down"
                        disabled={i() === props.links.length - 1}
                        onClick={() => move(i(), 1)}
                      >
                        <ArrowDownIcon />
                      </button>
                      <button type="button" class="btn ep-link-edit" aria-label={`Edit ${nameOf(l)}`} onClick={() => edit(i())}>
                        Edit
                      </button>
                      <button type="button" class="btn icon-btn" aria-label={`Remove ${nameOf(l)}`} title="Remove" onClick={() => remove(i())}>
                        <TrashIcon />
                      </button>
                    </span>
                  </li>
                )}
              </For>
            </ul>
          </Show>
          <Show when={!full()} fallback={<p class="muted">That’s ten, the most a profile can have. Remove one to add another.</p>}>
            {/* Not a form of its own: it sits inside Edit profile's form, so Enter adds the link instead of saving. */}
            <div
              class="ep-link-form"
              role="group"
              aria-label={editing() === undefined ? 'Add a link' : `Edit ${nameOf(props.links[editing()!]!)}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
                  e.preventDefault()
                  void submit()
                }
              }}
            >
              <label for={`${id}-url`}>Link</label>
              <input
                ref={urlInput}
                id={`${id}-url`}
                class="input"
                type="url"
                inputmode="url"
                placeholder="https://"
                autocomplete="url"
                value={url()}
                aria-invalid={!!problem()}
                aria-describedby={problem() ? `${id}-problem` : undefined}
                onInput={(e) => {
                  setUrl(e.currentTarget.value)
                  setProblem(undefined)
                }}
              />
              <label for={`${id}-title`}>
                Name <span class="muted">(optional; the site’s address shows if empty)</span>
              </label>
              <input id={`${id}-title`} class="input" type="text" maxLength={MAX_TITLE_LENGTH * 2} value={title()} onInput={(e) => setTitle(e.currentTarget.value)} />
              <Show when={problem()}>
                <p id={`${id}-problem`} class="ep-warn" role="alert">
                  {problem()}
                </p>
              </Show>
              <div class="ep-link-form-btns">
                <button type="button" class="btn primary" disabled={busy()} onClick={() => void submit()}>
                  {busy() ? 'Adding…' : editing() === undefined ? 'Add link' : 'Update link'}
                </button>
                <Show when={editing() !== undefined}>
                  <button type="button" class="btn" onClick={() => (focusRow(editing()!), reset())}>
                    Cancel
                  </button>
                </Show>
              </div>
            </div>
          </Show>
        </Show>
      </Show>
    </fieldset>
  )
}
