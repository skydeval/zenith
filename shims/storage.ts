/*
 * `#/storage` for the shared modules: the same keyed get/set over this
 * origin's localStorage. Values are
 * JSON under a `solid:` prefix so they never collide with anything else.
 */
class Storage<Scopes extends unknown[], Schema> {
  constructor(private readonly opts: {id: string}) {}

  private key(scopes: unknown[]) {
    return `solid:${this.opts.id}:${scopes.join(':')}`
  }

  set<Key extends keyof Schema>(scopes: [...Scopes, Key], value: Schema[Key]) {
    try {
      localStorage.setItem(this.key(scopes), JSON.stringify(value))
    } catch {
      /* Storage full or blocked: the value just isn't kept. */
    }
  }

  get<Key extends keyof Schema>(scopes: [...Scopes, Key]): Schema[Key] | undefined {
    try {
      const raw = localStorage.getItem(this.key(scopes))
      return raw == null ? undefined : (JSON.parse(raw) as Schema[Key])
    } catch {
      return undefined
    }
  }

  remove<Key extends keyof Schema>(scopes: [...Scopes, Key]) {
    try {
      localStorage.removeItem(this.key(scopes))
    } catch {
      /* Nothing to do. */
    }
  }

  removeMany<Key extends keyof Schema>(scopes: [...Scopes], keys: Key[]) {
    for (const k of keys) this.remove([...scopes, k] as [...Scopes, Key])
  }

  removeAll() {}
}

type AnyRecord = Record<string, unknown>

export const device = new Storage<[], AnyRecord>({id: 'bsky_device'})
export const account = new Storage<[string], AnyRecord>({id: 'bsky_account'})

export function useStorage(): never {
  throw new Error('React storage hook called in Zenith')
}
