import {createEffect, createMemo, createSignal, For, on, onCleanup, onMount, Show} from 'solid-js'
import {Portal} from 'solid-js/web'

import {featuredGifs, type Gif, gifPreviewUrl, searchGifs} from '../horizon/gifs'
import {placeStripes, stripeStyle} from '../lib/stripes'
import {settings} from '../state/settings'
import {CloseIcon} from './Icons'

/* A GIF's name for screen readers: its title, else its own description. */
const gifName = (g: Gif) => (g.title || '').trim() || (g.content_description || '').trim() || 'no title'

/*
 * the shared GIF picker, inside the composer itself: the composer grows to
 * hold it and shrinks back once a GIF is picked (or it's closed). Trending
 * GIFs, or a search after a short pause in typing, in a grid you can tab
 * through; more load by themselves as you scroll down it. Escape closes it.
 */
export function GifPicker(props: {id?: string; onPick: (gif: Gif) => void; onClose: () => void}) {
  const [typed, setTyped] = createSignal('')
  const [query, setQuery] = createSignal('')
  const [extra, setExtra] = createSignal<Gif[]>([])
  const [next, setNext] = createSignal<string>()
  const [loadingMore, setLoadingMore] = createSignal(false)
  let timer: number | undefined
  let grid: HTMLUListElement | undefined
  let end: HTMLLIElement | undefined
  let search: HTMLInputElement | undefined
  onCleanup(() => window.clearTimeout(timer))
  /*
   * Plain signals, not a resource: a resource loading again would have the
   * composer's Suspense blank the panel on every keystroke's search. The
   * GIFs shown stay until the new ones arrive.
   */
  const [results, setResults] = createSignal<Gif[]>([])
  const [loading, setLoading] = createSignal(true)
  const [failed, setFailed] = createSignal(false)
  let asked = 0
  /* Retry after a failed load asks again for the same GIFs. */
  const [tries, setTries] = createSignal(0)
  createEffect(
    on([query, tries], async ([q]) => {
      const mine = ++asked
      setLoading(true)
      try {
        const r = q ? await searchGifs(q) : await featuredGifs()
        if (mine !== asked) return
        setResults(r.results)
        setExtra([])
        setNext(r.next || undefined)
        setFailed(false)
        if (grid) grid.scrollTop = 0
      } catch {
        if (mine === asked) setFailed(true)
      } finally {
        if (mine === asked) setLoading(false)
      }
    }),
  )
  const gifs = () => [...(failed() ? [] : results()), ...extra()]

  /*
   * Stripes, not rows: three columns, each GIF going under the shortest
   * one so far, so no gap is left under a short GIF. The list stays in its
   * own order for Tab and screen readers; only where each one sits changes.
   * Rows are 1px, so a GIF spans as many as it is tall.
   */
  const COLS = 3
  const GAP = 6
  const [colWidth, setColWidth] = createSignal(0)
  /*
   * The grid's width, and the next page as its end comes near. Set up each
   * time the grid is made (again after a failed load is retried).
   */
  const watchGrid = (el: HTMLUListElement) => {
    grid = el
    const measure = () => setColWidth((el.clientWidth - GAP * (COLS - 1)) / COLS)
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    let io: IntersectionObserver | undefined
    queueMicrotask(() => {
      measure()
      if (!end) return
      io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && void more(), {root: el, rootMargin: '0px 0px 300px 0px'})
      io.observe(end)
    })
    onCleanup(() => {
      ro.disconnect()
      io?.disconnect()
    })
  }
  const placed = createMemo(() => {
    const list = gifs()
    const {spots, end} = placeStripes(
      list.map((g) => {
        const [w, h] = g.media_formats.tinygif.dims
        return h / w
      }),
      colWidth(),
      COLS,
      GAP,
      4,
    )
    return {spots: new Map(list.map((g, i) => [g, spots[i]!])), end}
  })
  const spot = (g: Gif) => {
    const s = placed().spots.get(g)
    return s && colWidth() ? stripeStyle(s) : undefined
  }

  /*
   * Resting on a GIF (or tabbing to it) shows it full size beside the
   * pointer, after a moment: the grid's tiles are small in a column. It
   * follows the pointer, stays on screen, and is only a picture (nothing
   * to click, and screen readers have the GIF's name already).
   */
  const [peek, setPeek] = createSignal<{gif: Gif; x: number; y: number}>()
  /*
   * With autoplay off, the GIFs show still; only the one pointed at or
   * focused moves (WCAG 2.2.2). Its larger view beside the pointer is that
   * same one, so it may move too.
   */
  const still = () => settings.disableAutoplay
  const [live, setLive] = createSignal<Gif>()
  let peekTimer: number | undefined
  onCleanup(() => window.clearTimeout(peekTimer))
  const PEEK_MAX = 320
  const peekSize = (g: Gif) => {
    const [w, h] = g.media_formats.gif.dims
    const k = Math.min(1, PEEK_MAX / Math.max(w, h, 1), (innerWidth - 24) / Math.max(w, 1), (innerHeight - 24) / Math.max(h, 1))
    return {w: Math.round(w * k), h: Math.round(h * k)}
  }
  const place = (g: Gif, x: number, y: number) => {
    const {w, h} = peekSize(g)
    const gap = 18
    const left = x + gap + w <= innerWidth - 8 ? x + gap : Math.max(8, x - gap - w)
    const top = Math.max(8, Math.min(y + gap, innerHeight - h - 8))
    return {x: left, y: top}
  }
  /* A short rest before the first one; moving straight on to the next GIF shows it at once. */
  const PEEK_DELAY = 150
  let lastPeek = 0
  const delay = () => (performance.now() - lastPeek < 250 ? 0 : PEEK_DELAY)
  const startPeek = (g: Gif, x: number, y: number) => {
    window.clearTimeout(peekTimer)
    setPeek(undefined)
    peekTimer = window.setTimeout(() => setPeek({gif: g, ...place(g, x, y)}), delay())
  }
  const movePeek = (g: Gif, x: number, y: number) => {
    const p = peek()
    if (p && p.gif === g) setPeek({gif: g, ...place(g, x, y)})
    else if (!p) {
      window.clearTimeout(peekTimer)
      peekTimer = window.setTimeout(() => setPeek({gif: g, ...place(g, x, y)}), delay())
    }
  }
  const endPeek = () => {
    window.clearTimeout(peekTimer)
    if (peek()) lastPeek = performance.now()
    setPeek(undefined)
  }
  const more = async () => {
    const pos = next()
    if (!pos || loadingMore() || loading()) return
    setLoadingMore(true)
    try {
      const r = query() ? await searchGifs(query(), pos) : await featuredGifs(pos)
      setExtra((all) => [...all, ...r.results])
      setNext(r.next || undefined)
    } catch {
      /* Tried again when the end comes into view again. */
    } finally {
      setLoadingMore(false)
    }
  }
  onMount(() => {
    requestAnimationFrame(() => search?.focus())
  })

  /*
   * The grid is one Tab stop (WCAG 2.1.1): arrow keys move between GIFs as
   * they sit on screen (up and down a column, across to the next one), Home
   * and End to the first and last, Enter or Space picks. The one last moved
   * to keeps the Tab stop; new pages loading in leave focus where it is.
   */
  const [current, setCurrent] = createSignal<Gif>()
  const tabStop = () => {
    const c = current()
    const list = gifs()
    return c && list.includes(c) ? c : list[0]
  }
  const gridKeys = (e: KeyboardEvent) => {
    const items = [...(grid?.querySelectorAll<HTMLButtonElement>('.gif-item') ?? [])]
    const at = items.indexOf(document.activeElement as HTMLButtonElement)
    if (at < 0) return
    let to: number | undefined
    if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = items.length - 1
    else if (/^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
      const r = items[at]!.getBoundingClientRect()
      const cx = r.left + r.width / 2
      const cy = r.top + r.height / 2
      let best = Infinity
      items.forEach((b, i) => {
        if (i === at) return
        const q = b.getBoundingClientRect()
        const dx = q.left + q.width / 2 - cx
        const dy = q.top + q.height / 2 - cy
        /* Only those that way; the nearest, keeping to the same column or line first. */
        const [main, side] = e.key === 'ArrowDown' ? [dy, dx] : e.key === 'ArrowUp' ? [-dy, dx] : e.key === 'ArrowRight' ? [dx, dy] : [-dx, dy]
        if (main <= 1) return
        const score = main + Math.abs(side) * 3
        if (score < best) {
          best = score
          to = i
        }
      })
    } else return
    e.preventDefault()
    if (to === undefined) return
    items[to]!.focus()
  }
  return (
    <section
      id={props.id}
      class="gif-panel"
      aria-label="Add a GIF"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          e.stopPropagation()
          props.onClose()
        }
      }}
    >
      <div class="gif-head">
        <label class="gif-search">
          <span class="sr">Search GIFs</span>
          <input
            ref={search}
            class="input"
            type="search"
            placeholder="Search KLIPY"
            maxLength={50}
            value={typed()}
            onInput={(e) => {
              const v = e.currentTarget.value
              setTyped(v)
              window.clearTimeout(timer)
              timer = window.setTimeout(() => setQuery(v.trim()), 300)
            }}
            onKeyDown={(e) => {
              /* Enter searches now (and never sends the post). */
              if (e.key === 'Enter') {
                e.preventDefault()
                window.clearTimeout(timer)
                setQuery(typed().trim())
              }
            }}
          />
        </label>
        <button type="button" class="tool" aria-label="Close GIFs" title="Close" onClick={() => props.onClose()}>
          <CloseIcon />
        </button>
      </div>
      <p class="sr" role="status">
        {loading() ? 'Loading GIFs' : failed() ? 'Couldn’t load GIFs' : `${gifs().length} GIFs`}
      </p>
      <Show when={peek()}>
        {(p) => (
          <Portal>
            <img
              class="gif-peek"
              src={gifPreviewUrl(p().gif.media_formats.gif.url)}
              alt=""
              aria-hidden="true"
              width={peekSize(p().gif).w}
              height={peekSize(p().gif).h}
              style={{left: `${p().x}px`, top: `${p().y}px`}}
            />
          </Portal>
        )}
      </Show>
      <Show
        when={!failed()}
        fallback={
          <p class="muted gif-failed">
            Couldn’t load GIFs.{' '}
            <button
              type="button"
              class="linklike"
              aria-disabled={loading()}
              onClick={() => {
                if (loading()) return
                /* The button goes once GIFs come: focus waits in the search box, and the count is said. */
                search?.focus()
                setTries((n) => n + 1)
              }}
            >
              Retry
            </button>
          </p>
        }
      >
        <ul
          ref={watchGrid}
          onScroll={endPeek}
          onKeyDown={gridKeys}
          class="gif-grid"
          classList={{'gif-stripes': colWidth() > 0 && gifs().length > 0}}
          aria-label={`${query() ? `GIFs for ${query()}` : 'Trending GIFs'}, arrow keys to move`}
          aria-busy={loading() || loadingMore()}
        >
          <For each={gifs()} fallback={<li class="muted gif-note">{loading() ? 'Loading…' : 'No GIFs found.'}</li>}>
            {(g) => (
              <li style={spot(g)}>
                <button
                  type="button"
                  class="gif-item"
                  tabindex={tabStop() === g ? 0 : -1}
                  aria-label={`Select GIF: ${gifName(g)}`}
                  onClick={() => {
                    endPeek()
                    props.onPick(g)
                  }}
                  onPointerEnter={(e) => {
                    setLive(g)
                    if (e.pointerType === 'mouse') startPeek(g, e.clientX, e.clientY)
                  }}
                  onPointerMove={(e) => e.pointerType === 'mouse' && movePeek(g, e.clientX, e.clientY)}
                  onPointerLeave={() => {
                    if (live() === g) setLive(undefined)
                    endPeek()
                  }}
                  onFocus={(e) => {
                    setCurrent(g)
                    setLive(g)
                    const r = e.currentTarget.getBoundingClientRect()
                    startPeek(g, r.right, r.top)
                  }}
                  onBlur={() => {
                    if (live() === g) setLive(undefined)
                    endPeek()
                  }}
                >
                  <img
                    src={gifPreviewUrl(still() && live() !== g ? (g.media_formats.preview?.url ?? g.media_formats.tinygif.url) : g.media_formats.tinygif.url)}
                    width={g.media_formats.tinygif.dims[0]}
                    height={g.media_formats.tinygif.dims[1]}
                    alt=""
                    loading="lazy"
                  />
                </button>
              </li>
            )}
          </For>
          <li ref={end} class="gif-end" aria-hidden="true" style={colWidth() ? {'grid-row': `${placed().end} / span 24`} : undefined}>
            <Show when={loadingMore()}>Loading…</Show>
          </li>
        </ul>
      </Show>
    </section>
  )
}
