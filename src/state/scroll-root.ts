import {createContext, useContext} from 'solid-js'

/*
 * The element a screen scrolls in. In the column deck each column scrolls
 * on its own; without a column, the window does.
 */
export const ScrollRoot = createContext<() => HTMLElement | undefined>(() => undefined)

export function useScrollRoot() {
  const root = useContext(ScrollRoot)
  return {
    root,
    top: () => root()?.scrollTop ?? window.scrollY,
    scrollTo: (y: number) => {
      const el = root()
      if (el) el.scrollTop = y
      else window.scrollTo(0, y)
    },
  }
}

/*
 * A column's refresh button: the feed shown in the column registers how to
 * go back to its top and read it again (and whether it's at it now).
 */
export type Refresher = {run: () => void; busy: () => boolean}
export const ColumnRefresh = createContext<(r: Refresher | undefined) => void>()

/*
 * Whether the layer a screen is in has finished sliding into place. A
 * screen holds back content that arrives during the slide (a thread's
 * replies), so the slide isn't interrupted redrawing it.
 */
export const LayerSettled = createContext<() => boolean>(() => true)
