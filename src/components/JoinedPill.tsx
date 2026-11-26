import {Show} from 'solid-js'

/*
 * When an account joined, from the `createdAt` Bluesky's views carry (no
 * labeler needed): "Joined Apr ’23", with the full date for screen readers
 * and on hover. Nothing for a missing or implausible date.
 */
export function joinedDate(createdAt: string | undefined): Date | undefined {
  if (!createdAt) return undefined
  const d = new Date(createdAt)
  if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2022 || d.getTime() > Date.now() + 86_400_000) return undefined
  return d
}

export function joinedText(d: Date): string {
  const month = d.toLocaleDateString(undefined, {month: 'short'})
  return `Joined ${month} ’${String(d.getFullYear()).slice(-2)}`
}

export function JoinedPill(props: {createdAt?: string; as?: 'li' | 'span'}) {
  return (
    <Show when={joinedDate(props.createdAt)}>
      {(d) => {
        const full = () => d().toLocaleDateString(undefined, {year: 'numeric', month: 'long', day: 'numeric'})
        const body = () => (
          <time class="pill joined-pill" datetime={d().toISOString()} title={`Joined ${full()}`}>
            <span aria-hidden="true">{joinedText(d())}</span>
            <span class="sr">Joined {full()}</span>
          </time>
        )
        return props.as === 'span' ? body() : <li>{body()}</li>
      }}
    </Show>
  )
}
