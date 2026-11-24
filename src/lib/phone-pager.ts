import {createSignal} from 'solid-js'

import {scrollBehavior} from './motion'

/*
 * The phone's pages: the menu first, then each open column, a whole screen
 * each, swiped between (the row scroll-snaps a page at a time). Each page
 * you settle on is a step in the browser's history, so Back (the button, or
 * the phone's edge swipe) returns to the page you were on before, not just
 * the one to the left.
 */

const ROW = '.deck-row'
const KEY = 'hzPage'

/** The page in view: 'menu', or a column's box id. */
const [shown, setShown] = createSignal<string>()
export const phonePage = shown

const row = () => document.querySelector<HTMLElement>(ROW)
const pages = (): HTMLElement[] => {
  const r = row()
  if (!r) return []
  const menu = r.querySelector<HTMLElement>(':scope > .menu-wrap')
  const cols = [...r.querySelectorAll<HTMLElement>(':scope > .deck > .column[data-box-id]')]
  return menu ? [menu, ...cols] : cols
}
const idOf = (el: HTMLElement) => el.dataset.boxId ?? 'menu'
const leftOf = (r: HTMLElement, el: HTMLElement) => el.getBoundingClientRect().left - r.getBoundingClientRect().left + r.scrollLeft

/** The page nearest the row's scroll position. */
function current(): string | undefined {
  const r = row()
  if (!r) return undefined
  let best: HTMLElement | undefined
  let dist = Infinity
  for (const el of pages()) {
    const d = Math.abs(leftOf(r, el) - r.scrollLeft)
    if (d < dist) (dist = d), (best = el)
  }
  return best && idOf(best)
}

/** Bring a page into view: 'menu', 'home' (the first column) or a column's box id. */
export function showPhonePage(id: string, smooth = true) {
  const r = row()
  if (!r) return
  const all = pages()
  const el = id === 'home' ? all.find((p) => p.dataset.boxId) : all.find((p) => idOf(p) === id)
  if (!el) return
  r.scrollTo({left: leftOf(r, el), behavior: smooth ? scrollBehavior() : 'auto'})
}

/*
 * Runs while the phone layout is on. Opens on the first column, then
 * follows the pages: settling on another one adds it to the history; Back
 * brings the one before it into view.
 */
export function startPhonePager(): () => void {
  const r = row()
  if (!r) return () => {}
  /* Set while Back is bringing a page in, so arriving there isn't a new step. */
  let returning: string | undefined
  let timer = 0
  const state = () => (history.state && typeof history.state === 'object' ? history.state : {}) as Record<string, unknown>

  const settle = () => {
    const id = current()
    if (!id) return
    setShown(id)
    if (returning) {
      if (returning === id) returning = undefined
      return
    }
    if (state()[KEY] === id) return
    history.pushState({...state(), [KEY]: id}, '')
  }
  const onScroll = () => {
    clearTimeout(timer)
    /* scrollend where there is one; otherwise once it has been still a moment. */
    timer = window.setTimeout(settle, 'onscrollend' in window ? 400 : 140)
  }
  const onEnd = () => {
    clearTimeout(timer)
    settle()
  }
  const onPop = (e: PopStateEvent) => {
    const want = (e.state as Record<string, unknown> | null)?.[KEY]
    if (typeof want !== 'string') return
    /* A page closed since: back to the first column instead. */
    const there = pages().some((p) => idOf(p) === want)
    const target = there ? want : 'home'
    returning = there ? want : current()
    showPhonePage(target)
    /* Already in view (or no scroll comes): nothing more to wait for. */
    window.setTimeout(() => {
      if (returning) {
        returning = undefined
        setShown(current())
      }
    }, 700)
  }

  /* Opens on the first column, not the menu, as the first step. */
  showPhonePage('home', false)
  requestAnimationFrame(() => {
    const id = current()
    setShown(id)
    if (id) history.replaceState({...state(), [KEY]: id}, '')
  })

  r.addEventListener('scroll', onScroll, {passive: true})
  r.addEventListener('scrollend', onEnd)
  window.addEventListener('popstate', onPop)
  return () => {
    clearTimeout(timer)
    r.removeEventListener('scroll', onScroll)
    r.removeEventListener('scrollend', onEnd)
    window.removeEventListener('popstate', onPop)
    setShown(undefined)
  }
}
