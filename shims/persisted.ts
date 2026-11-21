/*
 * `#/state/persisted` for the shared modules. the shared code keeps its whole saved
 * state there (one zod-checked blob); Zenith has its own session and
 * never writes that store. The shared code only reads `session.accounts` to
 * find an account's PDS URL, and falls back to the published current clients
 * when nothing is found, which is what an empty session gives it here.
 */
type Session = {accounts: Array<{did: string; pdsUrl?: string; service?: string}>; currentAccount?: unknown}

const defaults: Record<string, unknown> = {
  session: {accounts: [], currentAccount: undefined} satisfies Session,
}

export function get<T = unknown>(key: string): T {
  return defaults[key] as T
}

export async function write(_key: string, _value: unknown): Promise<void> {}

export function onUpdate(_key: string, _cb: (v: unknown) => void): () => void {
  return () => {}
}

export async function init(): Promise<void> {}
export async function clearStorage(): Promise<void> {}
