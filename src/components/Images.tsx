import {createSignal, For, Show} from 'solid-js'

import type {ImageView} from '../types'

/*
 * The lightbox is a native <dialog> opened with showModal(), which gives focus
 * trapping, Escape to close and focus return for free.
 */
export function Images(props: {images: ImageView[]}) {
  let dialog: HTMLDialogElement | undefined
  const [open, setOpen] = createSignal<ImageView>()

  const show = (img: ImageView) => {
    setOpen(img)
    dialog?.showModal()
  }
  const single = () => props.images.length === 1
  const ratio = (img: ImageView) =>
    img.aspectRatio && img.aspectRatio.width > 0 && img.aspectRatio.height > 0
      ? `${img.aspectRatio.width} / ${img.aspectRatio.height}`
      : '4 / 3'

  return (
    <>
      <div class="images" classList={{single: single()}} data-count={props.images.length}>
        <For each={props.images}>
          {(img, i) => (
            <button
              type="button"
              class="image"
              style={single() ? {'aspect-ratio': ratio(img)} : undefined}
              onClick={(e) => {
                e.stopPropagation()
                show(img)
              }}
            >
              <img src={img.thumb} alt={img.alt} loading="lazy" decoding="async" />
              <span class="sr">
                Open image {i() + 1} of {props.images.length}
              </span>
              <Show when={img.alt}>
                <span class="alt-badge" aria-hidden="true">
                  ALT
                </span>
              </Show>
            </button>
          )}
        </For>
      </div>
      <dialog
        ref={dialog}
        class="lightbox"
        aria-label="Image"
        onClick={(e) => {
          if (e.target === dialog) dialog?.close()
        }}
        onClose={() => setOpen(undefined)}
      >
        <Show when={open()}>
          {(img) => (
            <figure>
              <img src={img().fullsize} alt={img().alt} />
              <Show when={img().alt}>
                <figcaption>{img().alt}</figcaption>
              </Show>
            </figure>
          )}
        </Show>
        <button type="button" class="btn lightbox-close" onClick={() => dialog?.close()}>
          Close
        </button>
      </dialog>
    </>
  )
}
