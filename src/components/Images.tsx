import {For, Show} from 'solid-js'

import {dragScroll} from '../lib/drag-scroll'
import {settings} from '../state/settings'
import type {ImageView} from '../types'
import {openLightbox} from './Lightbox'

/**
 * A post's images; each opens the shared lightbox at that image. An image
 * marked as a spoiler (Horizon's media spoilers) stays blurred under a
 * "Spoiler" or "Content warning" pill until it's revealed.
 */
export function Images(props: {
  images: ImageView[]
  covered?: boolean[]
  contentWarning?: boolean
  onReveal?: (i: number) => void
  /** Some spoiler images are showing: a button under them covers them again. */
  revealed?: boolean
  onHide?: () => void
  carousel?: boolean
}) {
  const single = () => props.images.length === 1
  const ratio = (img: ImageView) =>
    img.aspectRatio && img.aspectRatio.width > 0 && img.aspectRatio.height > 0
      ? `${img.aspectRatio.width} / ${img.aspectRatio.height}`
      : '4 / 3'

  /* Width over height, for a single picture's size (it keeps its shape; a tall one is narrower, never cropped). */
  const num = (img: ImageView) =>
    img.aspectRatio && img.aspectRatio.width > 0 && img.aspectRatio.height > 0 ? img.aspectRatio.width / img.aspectRatio.height : 4 / 3

  const isCarousel = () => !!props.carousel && !single()
  /*
   * A carousel moves by dragging it with the mouse, with a swipe or
   * trackpad, or its scrollbar. The browser's own picture dragging is off
   * in it, or a drag would end up opening the picture.
   */
  let strip: HTMLDivElement | undefined
  const drag = (e: PointerEvent) => strip && dragScroll(e, strip)

  return (
    <>
    <div
      ref={strip}
      onPointerDown={isCarousel() ? drag : undefined}
      onDragStart={isCarousel() ? (e) => e.preventDefault() : undefined}
      class="images"
      classList={{single: single(), carousel: !!props.carousel && !single()}}
      data-count={props.images.length}
      role={props.carousel && !single() ? 'group' : undefined}
      aria-label={props.carousel && !single() ? `Carousel of ${props.images.length} images` : undefined}
    >
      <For each={props.images}>
        {(img, i) => (
          <button
            type="button"
            class="image"
            classList={{covered: !!props.covered?.[i()]}}
            style={single() ? {'aspect-ratio': ratio(img), '--r': String(num(img))} : props.carousel ? {'aspect-ratio': ratio(img)} : undefined}
            onClick={(e) => {
              e.stopPropagation()
              if (props.covered?.[i()]) {
                props.onReveal?.(i())
                return
              }
              /* Covered images are left out of the lightbox. */
              const shown = props.images.map((x, k) => ({x, k})).filter(({k}) => !props.covered?.[k])
              openLightbox(
                shown.map(({x}) => ({src: x.fullsize, alt: x.alt})),
                Math.max(0, shown.findIndex(({k}) => k === i())),
              )
            }}
          >
            <img draggable={!isCarousel()} src={img.thumb} alt={props.covered?.[i()] ? '' : img.alt} loading="lazy" decoding="async" />
            <Show
              when={props.covered?.[i()]}
              fallback={
                <span class="sr">
                  {single() ? 'Open image' : `Open image ${i() + 1} of ${props.images.length}`}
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
    <Show when={props.revealed && props.onHide}>
      <button
        type="button"
        class="linklike media-rehide"
        onClick={(e) => {
          e.stopPropagation()
          props.onHide?.()
        }}
      >
        Hide {props.contentWarning ? 'content warning' : 'spoiler'} again
      </button>
    </Show>
    </>
  )
}
