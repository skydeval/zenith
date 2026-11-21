import {createResource, createSignal, For, onCleanup, Show} from 'solid-js'

import {featuredGifs, type Gif, gifPreviewUrl, searchGifs} from '../horizon/gifs'
import {Dialog} from './Dialog'

/*
 * the shared GIF picker, on the web: trending GIFs, or a search (after a
 * short pause in typing), in a grid you can tab through; "Load more" reads
 * the next page. Picking one closes the dialog and hands the GIF back.
 */
export function GifPicker(props: {onPick: (gif: Gif) => void; onClose: () => void}) {
  const [typed, setTyped] = createSignal('')
  const [query, setQuery] = createSignal('')
  const [extra, setExtra] = createSignal<Gif[]>([])
  const [next, setNext] = createSignal<string>()
  const [loadingMore, setLoadingMore] = createSignal(false)
  let timer: number | undefined
  onCleanup(() => window.clearTimeout(timer))
  const [page] = createResource(query, async (q) => {
    setExtra([])
    const r = q ? await searchGifs(q) : await featuredGifs()
    setNext(r.next || undefined)
    return r.results
  })
  const gifs = () => [...(page.error ? [] : (page() ?? [])), ...extra()]
  const more = async () => {
    const pos = next()
    if (!pos || loadingMore()) return
    setLoadingMore(true)
    try {
      const r = query() ? await searchGifs(query(), pos) : await featuredGifs(pos)
      setExtra((all) => [...all, ...r.results])
      setNext(r.next || undefined)
    } finally {
      setLoadingMore(false)
    }
  }
  return (
    <Dialog open onClose={props.onClose} title="Add a GIF">
      <label class="field">
        <span class="sr">Search GIFs</span>
        <input
          type="search"
          placeholder="Search KLIPY"
          maxLength={50}
          value={typed()}
          autofocus
          onInput={(e) => {
            const v = e.currentTarget.value
            setTyped(v)
            window.clearTimeout(timer)
            timer = window.setTimeout(() => setQuery(v.trim()), 300)
          }}
        />
      </label>
      <p class="muted sr" role="status">
        {page.loading ? 'Loading GIFs' : `${gifs().length} GIFs`}
      </p>
      <Show when={!page.error} fallback={<p class="muted">Failed to load GIFs. Please try again.</p>}>
        <ul class="gif-grid" aria-label={query() ? `GIFs for ${query()}` : 'Trending GIFs'}>
          <For each={gifs()} fallback={<li class="muted">{page.loading ? 'Loading…' : 'No GIFs found.'}</li>}>
            {(g) => (
              <li>
                <button type="button" class="gif-item" aria-label={`Select GIF "${g.title}"`} onClick={() => props.onPick(g)}>
                  <img
                    src={gifPreviewUrl(g.media_formats.tinygif.url)}
                    width={g.media_formats.tinygif.dims[0]}
                    height={g.media_formats.tinygif.dims[1]}
                    alt=""
                    loading="lazy"
                  />
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <div class="dialog-actions">
        <Show when={next()}>
          <button type="button" class="btn" disabled={loadingMore()} onClick={() => void more()}>
            {loadingMore() ? 'Loading…' : 'Load more'}
          </button>
        </Show>
        <button type="button" class="btn" onClick={props.onClose}>
          Cancel
        </button>
      </div>
    </Dialog>
  )
}
