import {createResource, createSignal, createUniqueId, For, onCleanup, Show} from 'solid-js'

import {app} from '../lexicons'
import {suggestActors} from '../lib/handle-query'
import {displayName, profilePath} from '../lib/paths'
import {useApp} from '../state/api-context'
import {openRoute} from '../state/deck'
import type {ProfileBasic} from '../types'
import {Avatar} from './Avatar'
import {SearchIcon} from './Icons'

/*
 * The top bar's search box. As you type, a list drops down: searching for
 * what you typed first, then the accounts that match it (an exact handle
 * or DID looked up and put first), as Search's own box finds them. Arrow
 * keys move through it, Enter opens the one picked (with none picked, it
 * searches), Escape closes it. Whatever is opened gets a column of its own.
 */
export function TopSearch() {
  const {bridge} = useApp()
  const av = bridge.clients.appviewClient
  const listId = createUniqueId()
  const optionId = (i: number) => `${listId}-${i}`
  let input: HTMLInputElement | undefined

  const [draft, setDraft] = createSignal('')
  const [typed, setTyped] = createSignal('')
  const [open, setOpen] = createSignal(false)
  const [active, setActive] = createSignal(-1)
  let debounce = 0
  onCleanup(() => clearTimeout(debounce))
  const onType = (v: string) => {
    setDraft(v)
    setActive(-1)
    setOpen(true)
    clearTimeout(debounce)
    debounce = window.setTimeout(() => setTyped(v.trim()), 150)
  }
  const [suggestions] = createResource(typed, (term) =>
    suggestActors<ProfileBasic>((n, p) => av.call(n as never, p as never) as Promise<unknown>, {getProfile: app.bsky.actor.getProfile, typeahead: app.bsky.actor.searchActorsTypeahead}, term),
  )
  const people = () => (suggestions.error ? [] : (suggestions.latest ?? []))
  const term = () => draft().trim()
  /* The search option, then the accounts. */
  const count = () => (term() ? 1 + people().length : 0)
  const listShown = () => open() && !!term()

  const done = () => {
    setDraft('')
    setTyped('')
    setOpen(false)
    setActive(-1)
    if (input) input.value = ''
    input?.blur()
  }
  const searchFor = () => {
    const q = term()
    if (!q) return
    openRoute(`/search?q=${encodeURIComponent(q)}`)
    done()
  }
  const openPerson = (p: ProfileBasic) => {
    openRoute(profilePath(p.handle))
    done()
  }
  const pick = (i: number) => {
    if (i <= 0) return searchFor()
    const p = people()[i - 1]
    if (p) openPerson(p)
  }

  const onKey = (e: KeyboardEvent) => {
    const n = count()
    if (e.key === 'ArrowDown' && n) {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % n)
    } else if (e.key === 'ArrowUp' && n) {
      e.preventDefault()
      setOpen(true)
      setActive((i) => (i <= 0 ? n - 1 : i - 1))
    } else if (e.key === 'Escape' && listShown()) {
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      setActive(-1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      pick(listShown() ? active() : -1)
    }
  }

  return (
    <form
      class="top-search typeahead"
      role="search"
      aria-label="Search Bluesky"
      onSubmit={(e) => {
        e.preventDefault()
        searchFor()
      }}
    >
      <SearchIcon />
      <input
        ref={input}
        name="q"
        type="search"
        placeholder="Search"
        aria-label="Search posts, people and feeds"
        autocomplete="off"
        enterkeyhint="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={listShown()}
        aria-controls={listId}
        aria-activedescendant={listShown() && active() >= 0 ? optionId(active()) : undefined}
        value={draft()}
        onInput={(e) => onType(e.currentTarget.value)}
        onKeyDown={onKey}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      <Show when={listShown()}>
        <ul id={listId} role="listbox" aria-label="Search and accounts" class="typeahead-list top-search-list">
          <li role="presentation">
            <a
              href={`/search?q=${encodeURIComponent(term())}`}
              id={optionId(0)}
              role="option"
              aria-selected={active() === 0}
              class="typeahead-option top-search-term"
              classList={{active: active() === 0}}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(0)}
              onClick={(e) => {
                e.preventDefault()
                searchFor()
              }}
            >
              <span class="top-search-term-icon" aria-hidden="true">
                <SearchIcon />
              </span>
              <span class="typeahead-names">
                <b>Search for “{term()}”</b>
              </span>
            </a>
          </li>
          <For each={people()}>
            {(p, i) => (
              <li role="presentation">
                <a
                  href={profilePath(p.handle)}
                  id={optionId(i() + 1)}
                  role="option"
                  aria-selected={active() === i() + 1}
                  class="typeahead-option"
                  classList={{active: active() === i() + 1}}
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i() + 1)}
                  onClick={(e) => {
                    e.preventDefault()
                    openPerson(p)
                  }}
                >
                  <Avatar profile={p} size={32} noCard />
                  <span class="typeahead-names">
                    <b>{displayName(p)}</b>
                    <span class="handle">@{p.handle}</span>
                  </span>
                </a>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </form>
  )
}
