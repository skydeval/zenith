/* The shared modules' logger, writing to the console. No telemetry. */

type Meta = Record<string, unknown> | undefined

function make(prefix = '') {
  const log = (level: 'debug' | 'info' | 'warn' | 'error') => (message: unknown, meta?: Meta) => {
    if (level === 'debug' && !import.meta.env.DEV) return
    console[level](`${prefix}${String(message)}`, meta ?? '')
  }
  return {
    debug: log('debug'),
    info: log('info'),
    log: log('info'),
    warn: log('warn'),
    error: log('error'),
    metric: () => {},
    create: (context?: string) => make(context ? `[${context}] ` : prefix),
    Context: new Proxy({}, {get: (_t, k) => String(k)}) as Record<string, string>,
  }
}

export const logger = make()
/** `Logger.create(Logger.Context.X)`, as the shared modules call it: any context name works. */
export const Logger = {
  create: (context?: string) => make(context ? `[${context}] ` : ''),
  Context: new Proxy({}, {get: (_t, k) => String(k)}) as Record<string, string>,
}
export default logger
