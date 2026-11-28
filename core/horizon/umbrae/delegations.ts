/*
 * Handing Umbrae groups to prism (Umbrae design §5). prism holds no user session: to sync a group it needs a
 * single-use delegation token, minted by a member's own PDS and handed over
 * within 60 s. One member's delegation keeps a whole group in sync for
 * everyone.
 *
 * A cycle:
 * 1. `putDelegations {delegations: []}`, which answers `wanted` (the groups
 *    prism would like this member to delegate) and `callAgainBy`;
 * 2. the member's own groups that still need delegating (created this
 *    session, or last answered other than `ok`) join `wanted`;
 * 3. a token for each, at most 25, from the member's PDS;
 * 4. `putDelegations` with them, at once.
 *
 * Cycles run at sign-in and app open, by `callAgainBy` (about every 8
 * minutes on the reference PDS), at least every 50 minutes, and right after
 * a group is created; never in the background. Tokens are never stored,
 * logged or sent anywhere but prism. Results are kept in memory only.
 */

/** At most this many delegations per call (prism's limit). */
export const MAX_DELEGATIONS = 25
/** Call again at least this often while signed in (L-1). */
export const MAX_INTERVAL_MS = 50 * 60_000
/** Never call again sooner than this, whatever prism says. */
export const MIN_INTERVAL_MS = 60_000
/** After a failed cycle. */
export const RETRY_MS = 2 * 60_000

export type DelegationStatus = 'ok' | 'refused' | 'invalid' | 'unavailable'

export type PutDelegationsOutput = {
  /** `status` is a {@link DelegationStatus}; anything else reads as not ok. */
  results: {space: string; status: string}[]
  wanted: string[]
  callAgainBy: string
}

/**
 * What a cycle needs from the outside: prism's method, the PDS's token, and
 * the clock.
 */
export type DelegationEnv = {
  putDelegations(
    delegations: {space: string; token: string}[],
  ): Promise<PutDelegationsOutput>
  getDelegationToken(space: string): Promise<string>
  now(): number
}

/**
 * One account's delegation state. Results are kept per group in memory only.
 */
export class Delegator {
  /** The account's own groups that still need delegating. */
  private readonly own = new Set<string>()
  private running: Promise<number> | undefined

  constructor(private readonly env: DelegationEnv) {}

  /**
   * An own group to delegate at the next cycle: one just created, or one
   * whose last answer was not `ok`.
   */
  needs(space: string) {
    this.own.add(space)
  }

  /**
   * Run one cycle; resolves with when the next one is due (epoch ms). Never
   * throws. Concurrent calls share one cycle.
   */
  run(): Promise<number> {
    this.running ??= this.cycle().finally(() => {
      this.running = undefined
    })
    return this.running
  }

  private async cycle(): Promise<number> {
    const {env} = this
    let first: PutDelegationsOutput
    try {
      first = await env.putDelegations([])
    } catch {
      return env.now() + RETRY_MS
    }
    const targets = [...new Set([...first.wanted, ...this.own])].slice(
      0,
      MAX_DELEGATIONS,
    )
    if (targets.length === 0) return this.nextAt(first.callAgainBy)

    // Minted together, then handed over at once, well inside their 60 s.
    const minted = await Promise.all(
      targets.map(space =>
        env.getDelegationToken(space).then(
          token => ({space, token}),
          () => undefined,
        ),
      ),
    )
    const delegations = minted.filter(
      (d): d is {space: string; token: string} => d !== undefined,
    )
    for (const space of targets) {
      // A group whose token couldn't be minted is tried again next time.
      if (!delegations.some(d => d.space === space)) this.own.add(space)
    }
    if (delegations.length === 0) return this.nextAt(first.callAgainBy)

    let second: PutDelegationsOutput
    try {
      second = await env.putDelegations(delegations)
    } catch {
      for (const {space} of delegations) this.own.add(space)
      return env.now() + RETRY_MS
    }
    for (const {space, status} of second.results) {
      if (status === 'ok') this.own.delete(space)
      else this.own.add(space)
    }
    return this.nextAt(second.callAgainBy)
  }

  private nextAt(callAgainBy: string | undefined): number {
    const now = this.env.now()
    const asked = callAgainBy ? Date.parse(callAgainBy) : NaN
    const capped = Number.isFinite(asked)
      ? Math.min(asked, now + MAX_INTERVAL_MS)
      : now + MAX_INTERVAL_MS
    return Math.max(capped, now + MIN_INTERVAL_MS)
  }
}

/**
 * The app's foreground state, as the scheduler needs it.
 */
export type ForegroundEnv = {
  isForeground(): boolean
  /** Calls the listener on every change; returns the unsubscribe. */
  subscribe(listener: () => void): () => void
}

/**
 * Run `delegator`'s cycles while the app is in the foreground: one at once,
 * then each when the last one said, and one at every return to the
 * foreground that finds a cycle due. Returns the stop function.
 */
export function startDelegations(
  delegator: Delegator,
  foreground: ForegroundEnv,
  {
    now = Date.now,
    setTimer = (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimer = (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
  }: {
    now?: () => number
    setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>
    clearTimer?: (t: ReturnType<typeof setTimeout>) => void
  } = {},
): () => void {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let dueAt = 0

  const clear = () => {
    if (timer !== undefined) clearTimer(timer)
    timer = undefined
  }

  const tick = async () => {
    clear()
    if (stopped || !foreground.isForeground()) return
    dueAt = await delegator.run()
    if (stopped) return
    clear()
    timer = setTimer(() => void tick(), Math.max(0, dueAt - now()))
  }

  const unsubscribe = foreground.subscribe(() => {
    if (stopped) return
    if (!foreground.isForeground()) {
      clear()
      return
    }
    if (now() >= dueAt) void tick()
    else {
      clear()
      timer = setTimer(() => void tick(), dueAt - now())
    }
  })

  void tick()
  return () => {
    stopped = true
    clear()
    unsubscribe()
  }
}
