/*
 * Shared Horizon modules pair each plain store with a React hook. The app's
 * client reads the stores directly and never calls those hooks; this stand-in
 * only lets the modules load. A hook call is a bug, so it fails loudly.
 * Module-level helpers (createContext, memo) return inert values, since some
 * modules call them at import time.
 */
function hook(name: string) {
  return (): never => {
    throw new Error(`React ${name} called in Zenith`)
  }
}

export const useSyncExternalStore = hook('useSyncExternalStore')
export const useLayoutEffect = hook('useLayoutEffect')
export const useEffect = hook('useEffect')
export const useRef = hook('useRef')
export const useState = hook('useState')
export const useMemo = hook('useMemo')
export const useCallback = hook('useCallback')
export const useContext = hook('useContext')
export const useReducer = hook('useReducer')
export const useId = hook('useId')

export function createContext<T>(defaultValue: T) {
  return {Provider: () => null, Consumer: () => null, _default: defaultValue}
}
export function memo<T>(component: T): T {
  return component
}
export function forwardRef<T>(render: T): T {
  return render
}

export default {
  useSyncExternalStore,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  useMemo,
  useCallback,
  useContext,
  useReducer,
  useId,
  createContext,
  memo,
  forwardRef,
}
