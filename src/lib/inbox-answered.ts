/** An Umbrae report's times, as the service lists them. */
export type ReportTimes = {createdAt: string; updatedAt?: string}

/**
 * How many reports a moderator has answered since `seenAt` (when this
 * account last opened its reports, on any device): changed after it, and
 * changed at all since they were sent. With no `seenAt`, every answered
 * report counts.
 */
export function answeredSince(reports: ReportTimes[], seenAt: string | undefined): number {
  const seen = seenAt ? Date.parse(seenAt) : NaN
  return reports.filter((r) => {
    if (!r.updatedAt || r.updatedAt === r.createdAt) return false
    const updated = Date.parse(r.updatedAt)
    return Number.isNaN(seen) || updated > seen
  }).length
}
