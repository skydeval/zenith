import {For, Show} from 'solid-js'

import {settings} from '../state/settings'
import type {ImageView} from '../types'
import {openLightbox} from './Lightbox'

/**
 * A post's images; each opens the shared lightbox at that image. An image
 * marked as a spoiler (Horizon's media spoilers) stays blurred under a
 * "Spoiler" or "Content warning" pill until it's revealed.
 */
export function Images(props: {images: ImageView[]; covered?: boolean[]; contentWarning?: boolean; onReveal?: (i: number) => void}) {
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
            classList={{covered: !!props.covered?.[i()]}}
            style={single() ? {'aspect-ratio': ratio(img)} : undefined}
            onClick={(e) => {
              e.stopPropagation()
              if (props.covered?.[i()]) {
                props.onReveal?.(i())
                return
              }
              openLightbox(
                props.images.map((x) => ({src: x.fullsize, alt: x.alt})),
                i(),
              )
            }}
          >
            <img src={img.thumb} alt={props.covered?.[i()] ? '' : img.alt} loading="lazy" decoding="async" />
            <Show
              when={props.covered?.[i()]}
              fallback={
                <span class="sr">
                  Open image {i() + 1} of {props.images.length}
                </span>
              }
            >
              <span class="media-pill">
                {props.contentWarning ? 'Content warning' : 'Spoiler'}
                <span class="sr">, click to reveal image {i() + 1}</span>
              </span>
            </Show>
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
