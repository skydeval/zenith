import {createResource, createSignal, For, onCleanup, onMount, Show} from 'solid-js'

import {featuredGifs, type Gif, gifPreviewUrl, searchGifs} from '../horizon/gifs'
import {CloseIcon} from './Icons'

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
  const [page] = createResource(query, async (q) => {
    setExtra([])
    const r = q ? await searchGifs(q) : await featuredGifs()
    setNext(r.next || undefined)
    if (grid) grid.scrollTop = 0
    return r.results
  })
  const gifs = () => [...(page.error ? [] : (page() ?? [])), ...extra()]
  const more = async () => {
    const pos = next()
    if (!pos || loadingMore() || page.loading) return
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
    /* The end of the grid coming near: the next page. */
    if (!grid || !end) return
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && void more(), {root: grid, rootMargin: '0px 0px 300px 0px'})
    io.observe(end)
    onCleanup(() => io.disconnect())
  })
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
        {page.loading ? 'Loading GIFs' : `${gifs().length} GIFs`}
      </p>
      <Show when={!page.error} fallback={<p class="muted">Failed to load GIFs. Please try again.</p>}>
        <ul ref={grid} class="gif-grid" aria-label={query() ? `GIFs for ${query()}` : 'Trending GIFs'} aria-busy={page.loading || loadingMore()}>
          <For each={gifs()} fallback={<li class="muted gif-note">{page.loading ? 'Loading…' : 'No GIFs found.'}</li>}>
            {(g) => (
              <li>
                <button type="button" class="gif-item" aria-label={`Select GIF "${g.title}"`} onClick={() => props.onPick(g)}>
                  <img src={gifPreviewUrl(g.media_formats.tinygif.url)} width={g.media_formats.tinygif.dims[0]} height={g.media_formats.tinygif.dims[1]} alt="" loading="lazy" />
                </button>
              </li>
            )}
          </For>
          <li ref={end} class="gif-end" aria-hidden="true">
            <Show when={loadingMore()}>Loading…</Show>
          </li>
        </ul>
      </Show>
    </section>
  )
}
