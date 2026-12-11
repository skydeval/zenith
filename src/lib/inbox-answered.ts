/**
 * How many reports in `now` (report id to state, open or closed) a moderator
 * has answered since `seen` (the states when you last looked): closed or
 * reopened since, or closed and never seen.
 */
export function answeredSince(now: Record<string, string>, seen: Record<string, string>): number {
  return Object.entries(now).filter(([id, state]) => (id in seen ? seen[id] !== state : state === 'closed')).length
}
