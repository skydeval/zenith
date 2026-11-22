import {createSignal, createUniqueId, onCleanup, Show} from 'solid-js'
import {Portal} from 'solid-js/web'

import emojiData from 'emoji-picker-element-data/en/emojibase/data.json?url'

import {SmileIcon} from './Icons'

/*
 * The emoji picker: every current Unicode emoji, searchable, by category,
 * with a skin-tone choice it remembers and the ones used most first
 * (emoji-picker-element, made to work with keyboards and screen readers).
 * Its data comes from Horizon's own address, not a third party's, and it
 * loads the first time it's opened. Emoji the device can't draw are left
 * out.
 */
type PickerEl = HTMLElement & {dataSource: string; shadowRoot: ShadowRoot | null}

export function EmojiButton(props: {onPick: (emoji: string) => void; class?: string}) {
  const id = createUniqueId()
  const [open, setOpen] = createSignal<{x: number; y: number}>()
  let button: HTMLButtonElement | undefined
  let pop: HTMLDivElement | undefined

  const close = (refocus = true) => {
    setOpen(undefined)
    if (refocus) button?.focus({preventScroll: true})
  }
  const show = async () => {
    await import('emoji-picker-element')
    const r = button!.getBoundingClientRect()
    /* Below the button when there's room, else above; kept on screen. */
    const w = Math.min(352, innerWidth - 16)
    const h = Math.min(420, innerHeight - 16)
    const x = Math.max(8, Math.min(r.left, innerWidth - w - 8))
    const y = r.bottom + 6 + h <= innerHeight ? r.bottom + 6 : Math.max(8, r.top - 6 - h)
    setOpen({x, y})
  }
  const mountPicker = (host: HTMLDivElement) => {
    const picker = document.createElement('emoji-picker') as PickerEl
    picker.dataSource = emojiData
    picker.className = isDark() ? 'dark' : 'light'
    picker.addEventListener('emoji-click', (e) => {
      const unicode = (e as CustomEvent<{unicode?: string}>).detail.unicode
      if (unicode) {
        close(false)
        props.onPick(unicode)
      }
    })
    host.appendChild(picker)
    /* Straight to its search box. */
    const focusSearch = () => picker.shadowRoot?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
    requestAnimationFrame(focusSearch)
    setTimeout(focusSearch, 150)
  }
  const onDoc = (e: Event) => {
    if (!open()) return
    const t = e.target as Node
    if (pop?.contains(t) || button?.contains(t)) return
    close(false)
  }
  document.addEventListener('pointerdown', onDoc, true)
  onCleanup(() => document.removeEventListener('pointerdown', onDoc, true))

  return (
    <>
      <button
        ref={button}
        type="button"
        class={props.class ?? 'tool'}
        aria-label="Add emoji"
        title="Emoji"
        aria-haspopup="dialog"
        aria-expanded={!!open()}
        aria-controls={open() ? id : undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => (open() ? close() : void show())}
      >
        <SmileIcon />
      </button>
      <Show when={open()}>
        {(at) => (
          <Portal mount={button?.closest('dialog[open]') ?? document.body}>
            <div
              ref={(el) => {
                pop = el
                mountPicker(el)
              }}
              id={id}
              class="emoji-pop"
              role="dialog"
              aria-label="Emoji"
              style={{left: `${at().x}px`, top: `${at().y}px`}}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  close()
                }
              }}
            />
          </Portal>
        )}
      </Show>
    </>
  )
}

function isDark() {
  const t = document.documentElement.dataset.theme
  if (t === 'dark' || t === 'dim') return true
  if (t === 'light') return false
  return matchMedia('(prefers-color-scheme: dark)').matches
}
