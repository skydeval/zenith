/*
 * `#/state/session` and `#/state/session/network` for the shared modules that
 * import them. Zenith has its own session; these exports exist only
 * so modules like `routing/prism.ts` load. Their React hooks are never called.
 */
export function useMaybePdsClient(): never {
  throw new Error('React session hook called in Zenith')
}
export function useSession(): never {
  throw new Error('React session hook called in Zenith')
}
export function useAgent(): never {
  throw new Error('React session hook called in Zenith')
}
export function useAppviewClient(): never {
  throw new Error('React session hook called in Zenith')
}
export function useChatClient(): never {
  throw new Error('React session hook called in Zenith')
}
export function useMaybeChatClient(): never {
  throw new Error('React session hook called in Zenith')
}
export function usePdsClient(): never {
  throw new Error('React session hook called in Zenith')
}

/** Plain fetch: Zenith has no network-reachability tracker yet. */
export const networkAwareFetch: typeof fetch = (input, init) => fetch(input, init)
