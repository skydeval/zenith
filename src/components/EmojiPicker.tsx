import {createSignal, createUniqueId, onCleanup, Show} from 'solid-js'
import {Portal} from 'solid-js/web'

import emojiData from 'emoji-picker-element-data/en/emojibase/data.json?url'

import en from 'emoji-picker-element/i18n/en'

import {emojiPicture, favoriteEmoji, PRIDE, toggleFavoriteEmoji} from '../lib/emoji-extras'
import {provideContextMenu} from '../state/context-menu'
import {openContextMenu} from './ContextMenuHost'
import {SmileIcon} from './Icons'

/*
 * The emoji picker: every current Unicode emoji, searchable, by category,
 * with a skin-tone choice it remembers and the ones used most first
 * (emoji-picker-element, made to work with keyboards and screen readers).
 * Its data comes from Horizon's own address, not a third party's, and it
 * loads the first time it's opened. Emoji the device can't draw are left
 * out.
 */
type PickerEl = HTMLElement & {
  dataSource: string
  shadowRoot: ShadowRoot | null
  i18n: object
  customEmoji: Array<{name: string; shortcodes: string[]; url: string; category: string}>
  customCategorySorting: (a?: string, b?: string) => number
}

/*
 * Horizon's sections: Favorites first, then Pride. Each entry's name is what
 * screen readers say for it (and what search finds); the text it puts in
 * the post is looked up by that name.
 */
const FAVORITES = '★ Favorites'
const PRIDE_SECTION = 'Pride'
const order = (c?: string) => (c === FAVORITES ? 0 : c === PRIDE_SECTION ? 1 : 2)
const textByName = new Map<string, string>()
const textOf = (idOrName: string) => textByName.get(idOrName) ?? idOrName
function extras() {
  textByName.clear()
  const prideName = new Map(PRIDE.map((p) => [p.text, p.name]))
  const favs = favoriteEmoji().map((text) => {
    const name = `Favorite: ${prideName.get(text) ?? text}`
    textByName.set(name, text)
    return {name, shortcodes: ['favorite'], url: emojiPicture(text), category: FAVORITES}
  })
  const pride = PRIDE.map((p) => {
    textByName.set(p.name, p.text)
    return {name: p.name, shortcodes: [p.name.toLowerCase().replace(/\s+/g, '_'), 'pride'], url: emojiPicture(p.text), category: PRIDE_SECTION}
  })
  return [...favs, ...pride]
}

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
    /* Its own most-used row, under a clearer name. */
    picker.i18n = {...en, favoritesLabel: 'Frequently used'}
    picker.customCategorySorting = (a?: string, b?: string) => order(a) - order(b)
    picker.customEmoji = extras()
    picker.addEventListener('emoji-click', (e) => {
      const d = (e as CustomEvent<{unicode?: string; name?: string}>).detail
      const text = d.unicode ?? (d.name ? textOf(d.name) : undefined)
      if (text) {
        close(false)
        props.onPick(text)
      }
    })
    host.appendChild(picker)
    /* Right-click an emoji to pin it to Favorites, or unpin it. */
    onCleanup(
      provideContextMenu(host, (x, y) => {
        const hit = picker.shadowRoot?.elementFromPoint(x, y)?.closest<HTMLElement>('[id^="emo-"]')
        if (!hit) return false
        const text = textOf(hit.id.slice(4))
        if (!text) return false
        const pinned = favoriteEmoji().includes(text)
        return openContextMenu({
          x,
          y,
          from: hit,
          label: 'Emoji options',
          items: [
            {
              label: pinned ? 'Remove from Favorites' : 'Add to Favorites',
              onSelect: () => {
                toggleFavoriteEmoji(text)
                picker.customEmoji = extras()
              },
            },
          ],
        })
      }),
    )
    /* Straight to its search box. */
    const focusSearch = () => picker.shadowRoot?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
    requestAnimationFrame(focusSearch)
    setTimeout(focusSearch, 150)
  }
  const onDoc = (e: Event) => {
    if (!open()) return
    const t = e.target as Node
    if (pop?.contains(t) || button?.contains(t)) return
    /* Its own right-click menu (pinning to Favorites) doesn't close it. */
    if (t instanceof Element && t.closest('.menu-list')) return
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
