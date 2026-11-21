import {createEffect, createRoot, createSignal, Show} from 'solid-js'

/*
 * One image viewer for the whole app, in a native modal <dialog> (focus trap,
 * Escape, focus return). Opened for post images, avatars and banners. With
 * several images, arrow keys and buttons move between them.
 */
export type LightboxImage = {src: string; alt: string; kind?: 'image' | 'avatar' | 'banner'}

const state = createRoot(() => {
  const [images, setImages] = createSignal<LightboxImage[]>([])
  const [index, setIndex] = createSignal(0)
  return {images, setImages, index, setIndex}
})

export function openLightbox(images: LightboxImage[], start = 0) {
  state.setImages(images)
  state.setIndex(start)
}

export function Lightbox() {
  let dialog: HTMLDialogElement | undefined
  const current = () => state.images()[state.index()]
  const many = () => state.images().length > 1
  const go = (d: number) => {
    const n = state.images().length
    if (n > 1) state.setIndex((i) => (i + d + n) % n)
  }

  createEffect(() => {
    if (!dialog) return
    if (state.images().length && !dialog.open) dialog.showModal()
    if (!state.images().length && dialog.open) dialog.close()
  })

  return (
    <dialog
      ref={dialog}
      class="lightbox"
      classList={{avatar: current()?.kind === 'avatar'}}
      aria-label={current()?.kind === 'avatar' ? 'Profile picture' : current()?.kind === 'banner' ? 'Banner' : 'Image'}
      onClick={(e) => {
        if (e.target === dialog) dialog?.close()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1)
        else if (e.key === 'ArrowLeft') go(-1)
      }}
      onClose={() => state.setImages([])}
    >
      <Show when={current()}>
        {(img) => (
          <figure>
            <img src={img().src} alt={img().alt} />
            <Show when={img().alt}>
              <figcaption>{img().alt}</figcaption>
            </Show>
            <Show when={many()}>
              <p class="lightbox-count" aria-live="polite">
                {state.index() + 1} of {state.images().length}
              </p>
            </Show>
          </figure>
        )}
      </Show>
      <div class="lightbox-controls">
        <Show when={many()}>
          <button type="button" class="btn" onClick={() => go(-1)}>
            Previous
          </button>
          <button type="button" class="btn" onClick={() => go(1)}>
            Next
          </button>
        </Show>
        <button type="button" class="btn" onClick={() => dialog?.close()}>
          Close
        </button>
      </div>
    </dialog>
  )
}
