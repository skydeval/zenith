/*
 * A stand-in for `#/horizon/private/encoder`: the web encoder from core/,
 * with the .wasm located through Vite's `?url` import instead of Metro's
 * `require`. Everything else comes from core/ (`encode.ts`, `types.ts`), and
 * the glue and .wasm are its vendored kryphocron web build. Both load
 * lazily, on the first `loadEncoder()`, so nothing is fetched until a
 * kryphocron compose needs it.
 */
import {logger} from '#/logger'
import {encodeWith, type PreparePrivatePost} from '#/horizon/private/encoder/encode'
import {encodeFailureClassOf, type Encoder, PrivateEncodeFailedError} from '#/horizon/private/encoder/types'

export * from '#/horizon/private/encoder/types'

export function encoderAvailable(): boolean {
  return (
    typeof WebAssembly === 'object' &&
    typeof globalThis.crypto?.getRandomValues === 'function' &&
    typeof (globalThis as {navigator?: {locks?: unknown}}).navigator?.locks === 'object'
  )
}

let loading: Promise<Encoder> | undefined

export function loadEncoder(): Promise<Encoder> {
  if (!loading) {
    const attempt = load()
    loading = attempt
    attempt.catch(() => {
      if (loading === attempt) loading = undefined
    })
  }
  return loading
}

export function prewarmEncoder(): void {
  loadEncoder().catch((error: unknown) => {
    logger.warn('encoder: prewarm failed', {failureClass: encodeFailureClassOf(error)})
  })
}

async function load(): Promise<Encoder> {
  let prepare: PreparePrivatePost
  try {
    const [{default: wasmUrl}, glue] = await Promise.all([
      import('../vendor/kryphocron-web/kryphocron_web_bg.wasm?url'),
      import('../vendor/kryphocron-web/kryphocron_web.js'),
    ])
    await glue.default({module_or_path: wasmUrl})
    prepare = glue.preparePrivatePost
  } catch {
    throw new PrivateEncodeFailedError('load')
  }
  return {encode: (input) => encodeWith(prepare, input)}
}
