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
