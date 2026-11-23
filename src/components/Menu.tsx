import {createSignal, createUniqueId, For, type JSX, onCleanup, onMount, Show} from 'solid-js'
import {Portal} from 'solid-js/web'

import {provideContextMenu} from '../state/context-menu'
import {consumeDragClick} from '../state/deck'
import {isGuest} from '../state/guest'

/*
 * A menu button, as the ARIA menu pattern: the button opens a list of
 * items; arrow keys, Home and End move between them, Enter or Space runs
 * one, Escape or a click elsewhere closes it, and focus returns to the
 * button.
 *
 * `contextOf`: the element whose right-click (or menu key) opens this same
 * menu where the pointer is, in place of the browser's menu.
 */
/**
 * `checked`: a choice that's on or off; with `radio`, one of a set (only one on). They're announced as such and
 * show a tick when on.
 */
/**
 * `needsAccount`: hidden when signed out. `icon`: drawn before the label.
 * `keepOpen`: choosing it leaves the menu open (ticking several boxes).
 * `tickAfter`: an on/off item whose tick comes after its label, so it lines up with plain items.
 * `{section}`: a small heading over the items after it.
 */
export type MenuItem =
  | {label: string; onSelect: () => void; danger?: boolean; hidden?: boolean; checked?: boolean; radio?: boolean; needsAccount?: boolean; icon?: () => JSX.Element; keepOpen?: boolean; tickAfter?: boolean}
  | {section: string; hidden?: boolean}
  | 'divider'

/** `onDragStart`: the button is also a drag handle (pressed and moved, it drags; a click still opens the menu). */
export function Menu(props: {
  label: string
  items: MenuItem[]
  button?: JSX.Element
  class?: string
  contextOf?: (menu: HTMLElement) => Element | null
  onDragStart?: (e: PointerEvent) => void
}) {
  const id = createUniqueId()
  const [open, setOpen] = createSignal<false | 'below' | {x: number; y: number}>(false)
  let wrap: HTMLDivElement | undefined
  let button: HTMLButtonElement | undefined
  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) button?.focus({preventScroll: true})
  }
  onMount(() => {
    const at = props.contextOf && wrap ? props.contextOf(wrap) : null
    if (at) onCleanup(provideContextMenu(at, (x, y) => (setOpen({x, y}), true)))
  })
  return (
    <div class={`menu ${props.class ?? ''}`} ref={wrap}>
      <button
        ref={button}
        type="button"
        class="btn menu-btn"
        aria-haspopup="menu"
        aria-expanded={!!open()}
        aria-controls={id}
        aria-label={props.label}
        data-drag={props.onDragStart ? '' : undefined}
        onPointerDown={(e) => props.onDragStart?.(e)}
        onClick={() => {
          /* The press that ended a drag doesn't also open the menu. */
          if (props.onDragStart && consumeDragClick()) return
          open() ? close() : setOpen('below')
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setOpen('below')
          }
        }}
      >
        {props.button ?? <span aria-hidden="true">⋯</span>}
      </button>
      <Show when={open()} keyed>
        {(o) =>
          o === 'below' ? (
            <MenuList id={id} label={props.label} items={props.items} onClose={close} keep={button} />
          ) : (
            /* At the pointer: out of the column, so nothing clips it. */
            <Portal>
              <MenuList id={id} label={props.label} items={props.items} at={o} onClose={close} keep={button} />
            </Portal>
          )
        }
      </Show>
    </div>
  )
}

/*
 * The open list itself, shared by menu buttons and right-click menus.
 * `at`: where the pointer was, for a right-click menu (kept on screen);
 * without it the list drops below its button. `keep`: an element whose
 * presses don't count as a click elsewhere (its own button).
 */
export function MenuList(props: {
  id?: string
  label: string
  items: MenuItem[]
  at?: {x: number; y: number}
  onClose: (refocus: boolean) => void
  keep?: Element
}) {
  let list: HTMLUListElement | undefined
  /* Shown items, with no divider at either end or two together. */
  const items = () => {
    const shown = props.items.filter((i) => i === 'divider' || !(i.hidden || ('needsAccount' in i && i.needsAccount && isGuest())))
    return shown.filter((i, n) => i !== 'divider' || (n > 0 && n < shown.length - 1 && shown[n + 1] !== 'divider'))
  }
  const buttons = () => [...(list?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [])]
  const focusAt = (i: number) => {
    const all = buttons()
    if (!all.length) return
    all[(i + all.length) % all.length]!.focus({preventScroll: true})
  }
  const [pos, setPos] = createSignal(props.at)
  onMount(() => {
    if (props.at && list) {
      const r = list.getBoundingClientRect()
      setPos({x: Math.max(4, Math.min(props.at.x, innerWidth - r.width - 4)), y: Math.max(4, Math.min(props.at.y, innerHeight - r.height - 4))})
    }
    queueMicrotask(() => focusAt(0))
  })
  const onDoc = (e: Event) => {
    const t = e.target as Node
    if (list?.contains(t) || props.keep?.contains(t)) return
    props.onClose(false)
  }
  document.addEventListener('mousedown', onDoc, true)
  document.addEventListener('contextmenu', onDoc, true)
  const onScroll = () => props.at && props.onClose(false)
  document.addEventListener('scroll', onScroll, {capture: true, passive: true})
  onCleanup(() => {
    document.removeEventListener('mousedown', onDoc, true)
    document.removeEventListener('contextmenu', onDoc, true)
    document.removeEventListener('scroll', onScroll, {capture: true})
  })
  const onKey = (e: KeyboardEvent) => {
    const all = buttons()
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') focusAt(at + 1)
    else if (e.key === 'ArrowUp') focusAt(at - 1)
    else if (e.key === 'Home') focusAt(0)
    else if (e.key === 'End') focusAt(all.length - 1)
    else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault()
      props.onClose(e.key === 'Escape')
      return
    } else return
    e.preventDefault()
  }
  return (
    <ul
      ref={list}
      id={props.id}
      role="menu"
      aria-label={props.label}
      class="menu-list"
      classList={{'at-point': !!props.at}}
      style={pos() ? {left: `${pos()!.x}px`, top: `${pos()!.y}px`} : undefined}
      onKeyDown={onKey}
      onContextMenu={(e) => e.preventDefault()}
    >
      <For each={items()}>
        {(item) =>
          item === 'divider' ? (
            <li role="separator" class="menu-divider" />
          ) : 'section' in item ? (
            <li role="presentation" class="menu-heading">
              {item.section}
            </li>
          ) : (
            <li role="none">
              <button
                type="button"
                role={item.checked === undefined ? 'menuitem' : item.radio ? 'menuitemradio' : 'menuitemcheckbox'}
                aria-checked={item.checked === undefined ? undefined : item.checked}
                tabindex="-1"
                class="menu-item"
                classList={{danger: !!item.danger, choice: item.checked !== undefined && !item.tickAfter}}
                onClick={() => {
                  if (!item.keepOpen) props.onClose(true)
                  item.onSelect()
                }}
              >
                <Show when={item.icon}>{(ic) => <span class="menu-icon">{ic()()}</span>}</Show>
                <Show when={item.checked !== undefined && !item.tickAfter}>
                  <span class="menu-tick" aria-hidden="true">
                    {item.checked ? '✓' : ''}
                  </span>
                </Show>
                {item.label}
                <Show when={item.checked && item.tickAfter}>
                  <span class="menu-tick-after" aria-hidden="true">
                    ✓
                  </span>
                </Show>
              </button>
            </li>
          )
        }
      </For>
    </ul>
  )
}
