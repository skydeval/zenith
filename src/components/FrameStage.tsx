import {createSignal, type JSX, Show} from 'solid-js'

import {AVATAR, BANNER, type Frame, sourceRect} from '../lib/crop'

/*
 * The banner and picture in Edit profile, made hands-on (public and Umbrae
 * alike): a new image is framed right where it shows: dragged to move it,
 * the wheel or a pinch to zoom, or with the keyboard (arrow keys move, + and
 * - zoom). An image file can be dropped on it, and pressing the empty space
 * (not one of its buttons) picks one. The sliders under it stay, and say the
 * same thing in words.
 */
type Slot = 'avatar' | 'banner'
type Picked = {img: HTMLImageElement; frame: Frame}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function FrameStage(props: {
  slot: Slot
  class: string
  picked: Picked | null | undefined
  onFrame: (f: Frame) => void
  onFile: (f: File) => void
  onPick: () => void
  label: string
  children: JSX.Element
}) {
  const [dropping, setDropping] = createSignal(false)
  const [moving, setMoving] = createSignal(false)
  const aspect = () => (props.slot === 'avatar' ? AVATAR.aspect : BANNER.aspect)
  const live = () => (props.picked ? props.picked : undefined)
  let el: HTMLDivElement | undefined

  /* Move the picture by (dx, dy) screen pixels: the frame moves the other way. */
  const pan = (dx: number, dy: number) => {
    const p = live()
    if (!p || !el) return
    const w = p.img.naturalWidth
    const h = p.img.naturalHeight
    const r = sourceRect(w, h, aspect(), p.frame)
    const scale = r.sw / Math.max(1, el.clientWidth)
    const x = w - r.sw > 0.5 ? clamp(p.frame.x - (dx * scale) / (w - r.sw), 0, 1) : p.frame.x
    const y = h - r.sh > 0.5 ? clamp(p.frame.y - (dy * scale) / (h - r.sh), 0, 1) : p.frame.y
    if (x !== p.frame.x || y !== p.frame.y) props.onFrame({...p.frame, x, y})
  }
  const zoomBy = (factor: number) => {
    const p = live()
    if (!p) return
    const zoom = Math.round(clamp(p.frame.zoom * factor, 1, 4) * 100) / 100
    if (zoom !== p.frame.zoom) props.onFrame({...p.frame, zoom})
  }

  const pointers = new Map<number, {x: number; y: number}>()
  let pinch = 0
  let travelled = 0
  const spread = () => {
    const [a, b] = [...pointers.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  const onButton = (e: Event) => !!(e.target as Element | null)?.closest('button, input')

  const down = (e: PointerEvent) => {
    if (onButton(e) || e.button > 0) return
    travelled = 0
    if (!live()) return
    e.preventDefault()
    el?.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, {x: e.clientX, y: e.clientY})
    pinch = spread()
    setMoving(true)
  }
  const move = (e: PointerEvent) => {
    const last = pointers.get(e.pointerId)
    if (!last) return
    const dx = e.clientX - last.x
    const dy = e.clientY - last.y
    travelled += Math.abs(dx) + Math.abs(dy)
    pointers.set(e.pointerId, {x: e.clientX, y: e.clientY})
    if (pointers.size > 1) {
      const now = spread()
      if (pinch > 0 && now > 0) zoomBy(now / pinch)
      pinch = now
    } else pan(dx, dy)
  }
  const up = (e: PointerEvent) => {
    pointers.delete(e.pointerId)
    pinch = spread()
    if (!pointers.size) setMoving(false)
  }

  const keys = (e: KeyboardEvent) => {
    if (e.target !== el || !live()) return
    const step = e.shiftKey ? 40 : 10
    const by: Record<string, () => void> = {
      ArrowLeft: () => pan(step, 0),
      ArrowRight: () => pan(-step, 0),
      ArrowUp: () => pan(0, step),
      ArrowDown: () => pan(0, -step),
      '+': () => zoomBy(1.1),
      '=': () => zoomBy(1.1),
      '-': () => zoomBy(1 / 1.1),
    }
    const act = by[e.key]
    if (!act) return
    e.preventDefault()
    act()
  }

  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files')

  return (
    <div
      ref={el}
      class={props.class}
      classList={{'ep-stage': true, 'ep-framing': !!live(), 'ep-moving': moving(), 'ep-drop': dropping()}}
      tabIndex={live() ? 0 : undefined}
      role={live() ? 'group' : undefined}
      aria-roledescription={live() ? 'image framer' : undefined}
      aria-label={live() ? `${props.label}: drag, or use the arrow keys to move it, and + or - to zoom` : undefined}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(e) => {
        /* A press on the empty space picks an image; a drag that framed one doesn't. */
        if (onButton(e) || live() || travelled > 4) return
        props.onPick()
      }}
      onWheel={(e) => {
        if (!live()) return
        e.preventDefault()
        zoomBy(e.deltaY < 0 ? 1.08 : 1 / 1.08)
      }}
      onKeyDown={keys}
      onDragEnter={(e) => hasFiles(e) && (e.preventDefault(), setDropping(true))}
      onDragOver={(e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={(e) => {
        if (!el?.contains(e.relatedTarget as Node | null)) setDropping(false)
      }}
      onDrop={(e) => {
        setDropping(false)
        const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'))
        if (!file) return
        e.preventDefault()
        props.onFile(file)
      }}
    >
      {props.children}
      <Show when={live()}>
        <span class="ep-stage-hint" aria-hidden="true">
          Drag to move · scroll to zoom
        </span>
      </Show>
      <Show when={dropping()}>
        <span class="ep-stage-drop" aria-hidden="true">
          Drop to use as your {props.slot === 'avatar' ? 'picture' : 'banner'}
        </span>
      </Show>
    </div>
  )
}

/** The profile's head as it will read: name, handle, pronouns and bio, updated as they're typed. */
export function LiveHead(props: {name: string; handle?: string; pronouns?: string; bio: string; note?: string}) {
  return (
    <div class="ep-live" aria-hidden="true">
      <div class="ep-live-name" classList={{empty: !props.name.trim()}}>
        {props.name.trim() || props.handle || 'Your name'}
      </div>
      <div class="ep-live-sub">
        <Show when={props.handle}>
          <span>@{props.handle}</span>
        </Show>
        <Show when={props.pronouns}>
          <span class="ep-live-pronouns">{props.pronouns}</span>
        </Show>
        <Show when={props.note}>
          <span class="ep-live-note">{props.note}</span>
        </Show>
      </div>
      <Show when={props.bio.trim()}>
        <p class="ep-live-bio">{props.bio}</p>
      </Show>
    </div>
  )
}
