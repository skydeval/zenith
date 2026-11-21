import {For, Show} from 'solid-js'

import {settings} from '../state/settings'
import type {ImageView} from '../types'
import {openLightbox} from './Lightbox'

/** A post's images; each opens the shared lightbox at that image. */
export function Images(props: {images: ImageView[]}) {
  const single = () => props.images.length === 1
  const ratio = (img: ImageView) =>
    img.aspectRatio && img.aspectRatio.width > 0 && img.aspectRatio.height > 0
      ? `${img.aspectRatio.width} / ${img.aspectRatio.height}`
      : '4 / 3'

  return (
    <div class="images" classList={{single: single()}} data-count={props.images.length}>
      <For each={props.images}>
        {(img, i) => (
          <button
            type="button"
            class="image"
            style={single() ? {'aspect-ratio': ratio(img)} : undefined}
            onClick={(e) => {
              e.stopPropagation()
              openLightbox(
                props.images.map((x) => ({src: x.fullsize, alt: x.alt})),
                i(),
              )
            }}
          >
            <img src={img.thumb} alt={img.alt} loading="lazy" decoding="async" />
            <span class="sr">
              Open image {i() + 1} of {props.images.length}
            </span>
            <Show when={img.alt}>
              <span class="alt-badge" classList={{large: settings.largeAltBadge}} aria-hidden="true">
                ALT
              </span>
            </Show>
          </button>
        )}
      </For>
    </div>
  )
}
