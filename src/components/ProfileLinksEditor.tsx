import {createSignal, createUniqueId, For, Show} from 'solid-js'

import {getSupportProvider} from '#/features/profileLinks/providers'
import {MAX_PROFILE_LINKS, type ProfileLink} from '#/features/profileLinks/types'

import {linkLabel} from '../horizon/profile-links'
import {useApp} from '../state/api-context'
import {GripDotsIcon, PlusIcon} from './Icons'
import {LinkFormDialog} from './LinkFormDialog'
import {LinkIcon} from './ProfileLinks'

/*
 * Edit profile's links: the links as a
 * wrapping row of pills in their order, and an "Add link" pill at the end.
 * Pressing a pill opens its form (edit or remove); its grip reorders it, by
 * dragging or, from the keyboard, with the arrow keys. Changes stay with
 * the rest of the profile's until Save.
 */
export function ProfileLinksEditor(props: {links: ProfileLink[]; onChange: (links: ProfileLink[]) => void; loading?: boolean; error?: boolean}) {
  const {bridge} = useApp()
  /* The form: closed, adding (null), or editing the link at an index. */
  const [form, setForm] = createSignal<number | null>()
  const [said, setSaid] = createSignal('')
  const [dragging, setDragging] = createSignal<string>()
  const uid = createUniqueId()
  const labelId = `${uid}-label`
  const hintId = `${uid}-hint`
  let row: HTMLUListElement | undefined
  /* What had focus before the form opened, for when it closes. */
  let opener: HTMLElement | null = null

  const open = (i: number | null, from: HTMLElement) => {
    opener = from
    setForm(i)
  }
  const close = () => {
    setForm(undefined)
    const back = opener
    /* After the dialog has closed (it hands focus back to its opener, which a removed pill no longer is). */
    setTimeout(() => (back?.isConnected ? back : (row?.querySelector<HTMLElement>('.ep-link-add') ?? row?.querySelector<HTMLElement>('.ep-link-open')))?.focus(), 0)
  }

  const moveTo = (from: number, to: number, announce = true) => {
    if (to < 0 || to >= props.links.length || to === from) return
    const next = [...props.links]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved!)
    props.onChange(next)
    if (announce) setSaid(`Moved ${linkLabel(moved!)} to place ${to + 1} of ${next.length}.`)
  }

  const gripKeys = (e: KeyboardEvent, i: number) => {
    const to = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? i + 1 : e.key === 'Home' ? 0 : e.key === 'End' ? props.links.length - 1 : undefined
    if (to === undefined) return
    e.preventDefault()
    moveTo(i, to)
    /* The grip keeps focus as its pill moves. */
    queueMicrotask(() => row?.querySelectorAll<HTMLElement>('.ep-link-grip')[Math.max(0, Math.min(to, props.links.length - 1))]?.focus())
  }

  /* Dragging by the grip: the pill moves to wherever the pointer is over another pill. */
  const gripDown = (e: PointerEvent, url: string) => {
    if (e.button !== 0) return
    e.preventDefault()
    /* On the window: moving the row moves the grip in the page, which drops a pointer capture. */
    const id = e.pointerId
    setDragging(url)
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('.ep-link-item')
      const to = over ? Number(over.dataset.i) : -1
      const from = props.links.findIndex((l) => l.url === url)
      if (to >= 0 && from >= 0 && to !== from) moveTo(from, to, false)
    }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      setDragging(undefined)
      const at = props.links.findIndex((l) => l.url === url)
      if (at >= 0) setSaid(`${linkLabel(props.links[at]!)} is at place ${at + 1} of ${props.links.length}.`)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  const editing = () => {
    const f = form()
    return f === null || f === undefined ? null : (props.links[f] ?? null)
  }

  return (
    <div class="ep-links">
      <span class="ep-links-label" id={labelId}>
        Links
      </span>
      {/* How the grips work from the keyboard, said with each grip (WCAG 3.3.2). */}
      <span class="sr" id={hintId}>
        Use the arrow keys to move it, or open the link to move it earlier or later.
      </span>
      <span class="sr" role="status">
        {said()}
      </span>
      <Show when={!props.loading} fallback={<p class="muted">Loading your links…</p>}>
        <Show when={!props.error} fallback={<p class="ep-warn">Your links couldn’t be loaded, so they can’t be changed right now.</p>}>
          <ul ref={row} class="ep-link-row" aria-labelledby={labelId}>
            <For each={props.links}>
              {(l, i) => (
                <li class="ep-link-item" data-i={i()} classList={{dragging: dragging() === l.url}}>
                  <span class="profile-link ep-link-pill" classList={{support: !!getSupportProvider(l.url)}}>
                    <button
                      type="button"
                      class="ep-link-grip"
                      aria-label={`Reorder ${linkLabel(l)}, place ${i() + 1} of ${props.links.length}`}
                      aria-describedby={hintId}
                      title="Drag, or use the arrow keys, to reorder"
                      onPointerDown={(e) => gripDown(e, l.url)}
                      onKeyDown={(e) => gripKeys(e, i())}
                    >
                      <GripDotsIcon />
                    </button>
                    <button type="button" class="ep-link-open" aria-label={`Edit ${linkLabel(l)}`} aria-haspopup="dialog" onClick={(e) => open(i(), e.currentTarget)}>
                      <LinkIcon link={l} did={bridge.clients.did} />
                      <span class="profile-link-name">{linkLabel(l)}</span>
                    </button>
                  </span>
                </li>
              )}
            </For>
            <Show when={props.links.length < MAX_PROFILE_LINKS}>
              <li>
                <button type="button" class="ep-link-add" aria-label="Add a link" aria-haspopup="dialog" onClick={(e) => open(null, e.currentTarget)}>
                  <PlusIcon />
                  Add link
                </button>
              </li>
            </Show>
          </ul>
        </Show>
      </Show>
      <Show when={form() !== undefined}>
        <LinkFormDialog
          link={editing()}
          existingUrls={props.links.filter((_, i) => i !== form()).map((l) => l.url)}
          position={form() === null || form() === undefined ? undefined : {at: form()!, of: props.links.length}}
          onMove={(by) => {
            /* Moving without dragging (WCAG 2.5.7): the form follows its link. */
            const at = form()
            if (at === null || at === undefined) return
            const to = at + by
            if (to < 0 || to >= props.links.length) return
            moveTo(at, to)
            setForm(to)
          }}
          onSave={(saved) => {
            const at = form()
            props.onChange(at === null || at === undefined ? [...props.links, saved] : props.links.map((l, i) => (i === at ? saved : l)))
            setSaid(`${at === null ? 'Added' : 'Changed'} ${linkLabel(saved)}. Save your profile to keep it.`)
          }}
          onRemove={
            form() === null
              ? undefined
              : () => {
                  const gone = props.links[form()!]!
                  props.onChange(props.links.filter((_, i) => i !== form()))
                  setSaid(`Removed ${linkLabel(gone)}.`)
                  /* Its pill is gone; focus goes to Add link. */
                  opener = null
                }
          }
          onClose={close}
        />
      </Show>
    </div>
  )
}
