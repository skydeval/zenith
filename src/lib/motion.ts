import {settings} from '../state/settings'

/*
 * Whether to keep motion down: the Accessibility setting "Reduce motion"
 * (Always), or the system's reduced-motion preference when it follows the
 * system. Use it wherever script animates (smooth scrolling, slides); the
 * stylesheet covers CSS motion through `:root[data-motion="reduce"]`.
 */
export function reducedMotion(): boolean {
  if (settings.reduceMotion === 'on') return true
  try {
    return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** 'smooth' unless motion is reduced. */
export const scrollBehavior = (): ScrollBehavior => (reducedMotion() ? 'auto' : 'smooth')
