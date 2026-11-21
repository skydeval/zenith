import {createSignal, createUniqueId, For, type JSX, onCleanup, Show} from 'solid-js'

/*
 * A menu button, as the ARIA menu pattern: the button opens a list of
 * items; arrow keys, Home and End move between them, Enter or Space runs
 * one, Escape or a click elsewhere closes it, and focus returns to the
 * button.
 */
export type MenuItem = {label: string; onSelect: () => void; danger?: boolean; hidden?: boolean} | 'divider'

export function Menu(props: {label: string; items: MenuItem[]; button?: JSX.Element; class?: string}) {
  const id = createUniqueId()
  const [open, setOpen] = createSignal(false)
  let button: HTMLButtonElement | undefined
  let list: HTMLUListElement | undefined
  const items = () => props.items.filter((i) => i === 'divider' || !i.hidden)
  const buttons = () => [...(list?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
  const focusAt = (i: number) => {
    const all = buttons()
    if (!all.length) return
    all[(i + all.length) % all.length]!.focus()
  }
  const close = (refocus = true) => {
    setOpen(false)
    if (refocus) button?.focus()
  }
  const show = (focus: 'first' | 'last' = 'first') => {
    setOpen(true)
    queueMicrotask(() => focusAt(focus === 'first' ? 0 : buttons().length - 1))
  }
  const onDocClick = (e: MouseEvent) => {
    if (!open()) return
    const t = e.target as Node
    if (!list?.contains(t) && !button?.contains(t)) close(false)
  }
  document.addEventListener('mousedown', onDocClick)
  onCleanup(() => document.removeEventListener('mousedown', onDocClick))
  const onKey = (e: KeyboardEvent) => {
    const all = buttons()
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') focusAt(at + 1)
    else if (e.key === 'ArrowUp') focusAt(at - 1)
    else if (e.key === 'Home') focusAt(0)
    else if (e.key === 'End') focusAt(all.length - 1)
    else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault()
      close(e.key === 'Escape')
      return
    } else return
    e.preventDefault()
  }
  return (
    <div class={`menu ${props.class ?? ''}`}>
      <button
        ref={button}
        type="button"
        class="btn menu-btn"
        aria-haspopup="menu"
        aria-expanded={open()}
        aria-controls={id}
        aria-label={props.label}
        onClick={() => (open() ? close() : show())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            show(e.key === 'ArrowDown' ? 'first' : 'last')
          }
        }}
      >
        {props.button ?? <span aria-hidden="true">⋯</span>}
      </button>
      <Show when={open()}>
        <ul ref={list} id={id} role="menu" aria-label={props.label} class="menu-list" onKeyDown={onKey}>
          <For each={items()}>
            {(item) =>
              item === 'divider' ? (
                <li role="separator" class="menu-divider" />
              ) : (
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    tabindex="-1"
                    class="menu-item"
                    classList={{danger: !!item.danger}}
                    onClick={() => {
                      close()
                      item.onSelect()
                    }}
                  >
                    {item.label}
                  </button>
                </li>
              )
            }
          </For>
        </ul>
      </Show>
    </div>
  )
}
