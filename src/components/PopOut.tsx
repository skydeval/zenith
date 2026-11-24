import {createSignal, For, type JSX, onCleanup, Show} from 'solid-js'

import {Menu, type MenuItem} from './Menu'

/*
 * Popping a player out: it floats over the page in a small window you can
 * move (by its bar) and resize (by any edge or corner), from the mouse or the
 * keyboard (arrow keys; Shift for bigger steps), and it keeps playing while
 * you scroll and open other columns. It's the same player, only placed
 * differently, so nothing reloads. Where it was, a note says it's popped out,
 * with a way to bring it back.
 */
type Box = {x: number; y: number; w: number; h: number}
export type PopOut = ReturnType<typeof createPopOut>

const BAR = 30

/*
 * The window takes the video's own shape (wide, square or tall), with its bar
 * on top, and keeps that shape as it's resized: the picture fills it with no
 * bars at the sides or top. `ratio` is the video's width over its height.
 */
function fit(b: Box, ratio: number, minH = 120): Box {
  const maxW = Math.min(innerWidth - 16, (innerHeight - 16 - BAR) * ratio)
  const minW = Math.max(160, minH * ratio)
  const w = Math.max(Math.min(minW, maxW), Math.min(b.w, maxW))
  const h = Math.round(w / ratio) + BAR
  return {w, h, x: Math.max(8, Math.min(b.x, innerWidth - w - 8)), y: Math.max(8, Math.min(b.y, innerHeight - h - 8))}
}

/**
 * `ratio`: the video's width over its height, when it's known (16:9 otherwise).
 * `minHeightOf`: the smallest the picture may get (YouTube asks for at least 200 by 200 for its player).
 */
export function createPopOut(ratio: () => number | undefined = () => undefined, minHeightOf: number | (() => number) = 120) {
  const mh = () => (typeof minHeightOf === 'function' ? minHeightOf() : minHeightOf)
  const [box, setBox] = createSignal<Box>()
  const r = () => {
    const v = ratio()
    return v && Number.isFinite(v) && v > 0 ? v : 16 / 9
  }
  const open = () => {
    const k = r()
    /* Wide videos 400 across; tall ones 420 high (both kept within the window). */
    const w = k >= 1 ? 400 : 420 * k
    const b = fit({w, h: 0, x: innerWidth, y: innerHeight}, k, mh())
    setBox({...b, x: innerWidth - b.w - 24, y: innerHeight - b.h - 24})
    setBox(fit(box()!, k, mh()))
  }
  const onResize = () => box() && setBox(fit(box()!, r(), mh()))
  window.addEventListener('resize', onResize)
  onCleanup(() => window.removeEventListener('resize', onResize))
  return {
    box,
    set: (b: Box) => setBox(fit(b, r(), mh())),
    active: () => !!box(),
    open,
    close: () => setBox(undefined),
    toggle: () => (box() ? setBox(undefined) : open()),
  }
}

const moveBy = (b: Box, dx: number, dy: number) => ({...b, x: b.x + dx, y: b.y + dy})

type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const EDGES: Edge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
/* Resizing from an edge or corner: the shape is kept, and the opposite side stays put. */
const resizeFrom = (dir: Edge) => (b: Box, dx: number, dy: number): Box => {
  const ratio = b.w / (b.h - BAR)
  const fromW = dir.includes('e') ? dx : dir.includes('w') ? -dx : 0
  const fromH = (dir.includes('s') ? dy : dir.includes('n') ? -dy : 0) * ratio
  const grow = Math.abs(fromW) >= Math.abs(fromH) ? fromW : fromH
  const w = b.w + grow
  const h = Math.round(w / ratio) + BAR
  return {w, h, x: dir.includes('w') ? b.x + (b.w - w) : b.x, y: dir.includes('n') ? b.y + (b.h - h) : b.y}
}
/* Resizing follows whichever way the corner moved more; the shape is kept. */
const sizeBy = (b: Box, dx: number, dy: number) => {
  const ratio = b.w / (b.h - BAR)
  const grow = Math.abs(dx) >= Math.abs(dy * ratio) ? dx : dy * ratio
  return {...b, w: b.w + grow}
}

/** The player's frame: in place in the post, or popped out. `ref` gets the frame (for full screen). */
/** `fixed`: moved only, never resized or closed (the music player's window). */
export function PopOutFrame(props: {ctl: PopOut; title: string; class?: string; fixed?: boolean; onClose?: () => void; ref?: (el: HTMLDivElement) => void; children: JSX.Element}) {
  let wrap: HTMLDivElement | undefined
  const drag = (e: PointerEvent, change: (b: Box, dx: number, dy: number) => Box) => {
    const start = props.ctl.box()
    if (e.button !== 0 || !start) return
    e.preventDefault()
    const sx = e.clientX
    const sy = e.clientY
    wrap?.classList.add('moving')
    const move = (ev: PointerEvent) => props.ctl.set(change(start, ev.clientX - sx, ev.clientY - sy))
    const up = () => {
      wrap?.classList.remove('moving')
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const keys = (e: KeyboardEvent, change: (b: Box, dx: number, dy: number) => Box) => {
    const step = e.shiftKey ? 60 : 20
    const d = ({ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step]} as Record<string, [number, number]>)[e.key]
    const b = props.ctl.box()
    if (!d || !b) return
    e.preventDefault()
    e.stopPropagation()
    props.ctl.set(change(b, d[0], d[1]))
  }
  /*
   * Moving and sizing without dragging (WCAG 2.5.7): to a corner of the
   * window, or a size bigger or smaller (the shape is kept).
   */
  const toCorner = (top: boolean, left: boolean) => {
    const b = props.ctl.box()
    if (b) props.ctl.set({...b, x: left ? 8 : innerWidth - b.w - 8, y: top ? 8 : innerHeight - b.h - 8})
  }
  const resize = (by: number) => {
    const b = props.ctl.box()
    if (!b) return
    /* Grown or shrunk about its centre, then kept inside the window. */
    const next = sizeBy(b, by, 0)
    props.ctl.set({...next, x: b.x - (next.w - b.w) / 2, y: b.y - (next.w - b.w) / (2 * (b.w / (b.h - BAR)))})
  }
  const windowItems = (): MenuItem[] => [
    ...(props.fixed
      ? []
      : ([{label: 'Bigger', onSelect: () => resize(80)}, {label: 'Smaller', onSelect: () => resize(-80)}, 'divider'] as MenuItem[])),
    {label: 'Move to the top left', onSelect: () => toCorner(true, true)},
    {label: 'Move to the top right', onSelect: () => toCorner(true, false)},
    {label: 'Move to the bottom left', onSelect: () => toCorner(false, true)},
    {label: 'Move to the bottom right', onSelect: () => toCorner(false, false)},
  ]
  return (
    <>
      <Show when={props.ctl.active()}>
        <div class="yt-away">
          <span>Playing in a pop-out window</span>
          <button type="button" class="btn" onClick={() => props.ctl.close()}>
            Bring it back
          </button>
        </div>
      </Show>
      <div
        class={`popframe ${props.class ?? ''}`}
        ref={(el) => {
          wrap = el
          props.ref?.(el)
        }}
        classList={{floating: props.ctl.active()}}
        role={props.ctl.active() ? 'region' : undefined}
        aria-label={props.ctl.active() ? `Pop-out player: ${props.title}` : undefined}
        style={(() => {
          const b = props.ctl.box()
          return b ? {left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`} : undefined
        })()}
      >
        <Show when={props.ctl.active()}>
          <div class="yt-bar">
            <button
              type="button"
              class="yt-grab"
              aria-label="Move the pop-out player (arrow keys)"
              title="Drag to move"
              onPointerDown={(e) => drag(e, moveBy)}
              onKeyDown={(e) => keys(e, moveBy)}
            >
              <span class="yt-bar-title">{props.title}</span>
            </button>
            <Menu label="Pop-out player: size and place" class="yt-bar-menu" items={windowItems()} />
            {/* Closing the window puts the player back in its post. */}
            <Show when={!props.fixed}>
              <button type="button" class="yt-bar-btn" aria-label="Close the pop-out (back into the post)" title="Close the pop-out" onClick={() => props.ctl.close()}>
                <span aria-hidden="true">×</span>
              </button>
            </Show>
          </div>
        </Show>
        <div class="yt-stage">{props.children}</div>
        <Show when={props.ctl.active() && !props.fixed}>
          {/* Every edge and corner resizes it, keeping its shape, as a window's do. */}
          <For each={EDGES}>{(dir) => <span class={`pop-edge pop-${dir}`} aria-hidden="true" onPointerDown={(e) => drag(e, resizeFrom(dir))} />}</For>
          {/* From the keyboard: shown only while focused (arrow keys). */}
          <button
            type="button"
            class="pop-size-key"
            aria-label="Resize the pop-out player (arrow keys)"
            onKeyDown={(e) => keys(e, sizeBy)}
          >
            Resize
          </button>
        </Show>
      </div>
    </>
  )
}

/*
 * The floating windows (a popped-out player, the music player's own
 * window and its video) sit over the page. When keyboard focus lands on
 * something one of them hides completely, the list it's in scrolls it clear
 * (WCAG 2.4.11). Mounted once, by the Shell; returns its cleanup.
 */
const FLOATING = '.popframe.floating, .music-stage.music-stage-window:not(.resting), .music-stage.music-stage-slot:not(.resting), .music-amp-float'

const covers = (w: DOMRect, r: DOMRect) => w.left <= r.left && w.right >= r.right && w.top <= r.top && w.bottom >= r.bottom

function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p)
    if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

export function keepFocusClearOfFloating(): () => void {
  const onFocus = (e: FocusEvent) => {
    const el = e.target as HTMLElement | null
    if (!el || !(el instanceof HTMLElement) || el.closest(FLOATING)) return
    const r = el.getBoundingClientRect()
    if (!r.width && !r.height) return
    const win = [...document.querySelectorAll<HTMLElement>(FLOATING)].map((w) => w.getBoundingClientRect()).find((w) => covers(w, r))
    if (!win) return
    const box = scrollerOf(el)
    if (!box) return
    /* Above the window if there's room to scroll that way, else below it. */
    const before = box.scrollTop
    box.scrollTop += r.bottom - win.top + 8
    if (covers(win, el.getBoundingClientRect())) {
      box.scrollTop = before
      box.scrollTop -= win.bottom - r.top + 8
    }
  }
  document.addEventListener('focusin', onFocus)
  return () => document.removeEventListener('focusin', onFocus)
}
