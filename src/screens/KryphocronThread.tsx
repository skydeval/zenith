import {A} from '@solidjs/router'

/** Placeholder until the shared kryphocron thread fetch is wired in. */
export function KryphocronThread() {
  return (
    <section aria-labelledby="kt-title" class="pad">
      <h1 id="kt-title" class="screen-title">
        Kryphocron thread
      </h1>
      <p class="muted">Opening kryphocron threads isn't in the Zenith yet. The post shows in your feeds.</p>
      <p>
        <A href="/">Back to Following</A>
      </p>
    </section>
  )
}
