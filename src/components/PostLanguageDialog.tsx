import {createEffect, createMemo, createSignal, For, Show} from 'solid-js'

import {LANGUAGES, LANGUAGES_MAP_CODE2} from '#/locale/languages'

import {Dialog} from './Dialog'

/*
 * the shared "More languages..." for a post: every language, searchable, up
 * to three at once, chosen ones listed first. Done hands back the codes in
 * the order they were ticked.
 */
export const MAX_POST_LANGUAGES = 3

/** Two-letter languages only, once each, by name. */
export const PICKABLE_LANGUAGES = [...new Map(LANGUAGES.filter((l) => !!l.code2).map((l) => [l.code2, l])).values()].sort((a, b) => a.name.localeCompare(b.name))

export const languageName = (code: string) => LANGUAGES_MAP_CODE2[code]?.name ?? code
/** "en,ja" as people read it: "English + Japanese". */
export const languagesLabel = (codes: string) =>
  codes
    .split(',')
    .filter(Boolean)
    .map(languageName)
    .join(' + ')

export function PostLanguageDialog(props: {open: boolean; current: string[]; onClose: () => void; onDone: (codes: string[]) => void}) {
  const [picked, setPicked] = createSignal<string[]>([])
  const [filter, setFilter] = createSignal('')
  /*
   * The chosen ones first, sorted once as it opens: re-sorting as boxes are
   * ticked would move the ticked box, and keyboard focus with it (WCAG 2.4.3).
   */
  const [order, setOrder] = createSignal(PICKABLE_LANGUAGES)
  createEffect(() => {
    if (!props.open) return
    const now = props.current.filter((c) => LANGUAGES_MAP_CODE2[c])
    setPicked(now)
    setOrder([...PICKABLE_LANGUAGES.filter((l) => now.includes(l.code2)), ...PICKABLE_LANGUAGES.filter((l) => !now.includes(l.code2))])
    setFilter('')
  })
  const full = () => picked().length >= MAX_POST_LANGUAGES
  const shown = createMemo(() => {
    const q = filter().trim().toLowerCase()
    return q ? order().filter((l) => l.name.toLowerCase().includes(q) || l.code2 === q) : order()
  })
  const toggle = (code: string, on: boolean) => setPicked((p) => (on ? (p.includes(code) || p.length >= MAX_POST_LANGUAGES ? p : [...p, code]) : p.filter((c) => c !== code)))
  return (
    <Dialog open={props.open} onClose={props.onClose} title="Choose post languages" description={`Select up to ${MAX_POST_LANGUAGES} languages used in this post.`}>
      <p class="muted setting-desc" aria-live="polite">
        {picked().length ? `Chosen: ${picked().map(languageName).join(', ')}` : 'None chosen yet'}
        <Show when={full()}> (that's the most)</Show>
      </p>
      <label for="post-lang-filter" class="field-label">
        Find a language
      </label>
      <input id="post-lang-filter" class="input" type="search" value={filter()} onInput={(e) => setFilter(e.currentTarget.value)} autocomplete="off" />
      <fieldset class="lang-list">
        <legend class="sr">Post languages</legend>
        <For each={shown()} fallback={<p class="muted" role="status">No languages match</p>}>
          {(l) => (
            <label class="lang-opt" classList={{off: full() && !picked().includes(l.code2)}}>
              <input
                type="checkbox"
                checked={picked().includes(l.code2)}
                disabled={full() && !picked().includes(l.code2)}
                onChange={(e) => toggle(l.code2, e.currentTarget.checked)}
              />
              <span>{l.name}</span>
            </label>
          )}
        </For>
      </fieldset>
      <div class="dialog-actions">
        <button type="button" class="btn" onClick={() => props.onClose()}>
          Cancel
        </button>
        <button
          type="button"
          class="btn primary"
          disabled={!picked().length}
          onClick={() => {
            props.onDone(picked())
            props.onClose()
          }}
        >
          Done
        </button>
      </div>
    </Dialog>
  )
}
