/* The React Native APIs the shared modules touch, as they behave on web. */

type PlatformSelect = {web?: unknown; default?: unknown; [os: string]: unknown}

export const Platform = {
  OS: 'web' as const,
  Version: 0,
  select<T>(spec: PlatformSelect): T {
    return ('web' in spec ? spec.web : spec.default) as T
  },
}

type AppStateStatus = 'active' | 'background'

function status(): AppStateStatus {
  return document.visibilityState === 'visible' ? 'active' : 'background'
}

export const AppState = {
  get currentState(): AppStateStatus {
    return status()
  },
  addEventListener(_type: 'change', listener: (s: AppStateStatus) => void) {
    const on = () => listener(status())
    document.addEventListener('visibilitychange', on)
    return {remove: () => document.removeEventListener('visibilitychange', on)}
  },
}

export type Insets = {top?: number; left?: number; bottom?: number; right?: number}

export const Dimensions = {
  get(_what: 'window' | 'screen') {
    return {width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio || 1, fontScale: 1}
  },
  addEventListener(_type: 'change', listener: () => void) {
    window.addEventListener('resize', listener)
    return {remove: () => window.removeEventListener('resize', listener)}
  },
}

/* On web, announcements go through live regions in the page (the shared announcer's own), so the system call does nothing, as in React Native Web. */
export const AccessibilityInfo = {
  announceForAccessibility(_message: string) {},
}
