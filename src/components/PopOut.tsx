import {createSignal, type JSX, onCleanup, Show} from 'solid-js'

/*
 * Popping a player out: it floats over the page in a small window you can
 * move (by its bar) and resize (by its corner), from the mouse or the
 * keyboard (arrow keys; Shift for bigger steps), and it keeps playing while
 * you scroll and open other columns. It's the same player, only placed
 * differently, so nothing reloads. Where it was, a note says it's popped out,
 * with a way to bring it back.
 */
type Box = {x: number; y: number; w: number; h: number}
export type PopOut = ReturnType<typeof createPopOut>

const BAR = 30

function clampBox(b: Box): Box {
  const w = Math.max(240, Math.min(b.w, innerWidth - 16))
  const h = Math.max(135 + BAR, Math.min(b.h, innerHeight - 16))
  return {w, h, x: Math.max(8, Math.min(b.x, innerWidth - w - 8)), y: Math.max(8, Math.min(b.y, innerHeight - h - 8))}
}

export function createPopOut() {
  const [box, setBox] = createSignal<Box>()
  const open = () => {
    const w = Math.min(400, innerWidth - 32)
    const h = Math.round((w * 9) / 16) + BAR
    setBox(clampBox({w, h, x: innerWidth - w - 24, y: innerHeight - h - 24}))
  }
  const onResize = () => box() && setBox(clampBox(box()!))
  window.addEventListener('resize', onResize)
  onCleanup(() => window.removeEventListener('resize', onResize))
  return {
    box,
    set: (b: Box) => setBox(clampBox(b)),
    active: () => !!box(),
    open,
    close: () => setBox(undefined),
    toggle: () => (box() ? setBox(undefined) : open()),
  }
}

const moveBy = (b: Box, dx: number, dy: number) => ({...b, x: b.x + dx, y: b.y + dy})
const sizeBy = (b: Box, dx: number, dy: number) => ({...b, w: b.w + dx, h: b.h + dy})

/** The player's frame: in place in the post, or popped out. `ref` gets the frame (for full screen). */
export function PopOutFrame(props: {ctl: PopOut; title: string; class?: string; onClose?: () => void; ref?: (el: HTMLDivElement) => void; children: JSX.Element}) {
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
            <button type="button" class="yt-bar-btn" aria-label="Bring back into the post" title="Bring back into the post" onClick={() => props.ctl.close()}>
              <span aria-hidden="true">⤓</span>
            </button>
            <Show when={props.onClose}>
              <button type="button" class="yt-bar-btn" aria-label="Close player" title="Close player" onClick={() => props.onClose?.()}>
                <span aria-hidden="true">×</span>
              </button>
            </Show>
          </div>
        </Show>
        <div class="yt-stage">{props.children}</div>
        <Show when={props.ctl.active()}>
          <button
            type="button"
            class="yt-size"
            aria-label="Resize the pop-out player (arrow keys)"
            title="Drag to resize"
            onPointerDown={(e) => drag(e, sizeBy)}
            onKeyDown={(e) => keys(e, sizeBy)}
          />
        </Show>
      </div>
    </>
  )
}
