import {createRoot, createSignal} from 'solid-js'

/*
 * Signed out, Horizon still works for reading: feeds, threads, profiles,
 * search and trends come from the public AppView. Anything that acts as an
 * account (posting, liking, following, saving, changing account settings)
 * opens the sign-in box instead.
 */
const state = createRoot(() => {
  const [guest, setGuest] = createSignal(false)
  const [signInOpen, setSignInOpen] = createSignal(false)
  return {guest, setGuest, signInOpen, setSignInOpen}
})

/** Whether nobody is signed in. Reactive. */
export const isGuest = state.guest
export const setGuest = state.setGuest

/** The sign-in box over the app: signing in as a guest, or adding another account. Reactive. */
export const signInOpen = state.signInOpen
export const setSignInOpen = state.setSignInOpen

/**
 * Guard for anything that needs an account: true when signed in; signed out,
 * opens the sign-in box and returns false.
 */
export function needAccount(): boolean {
  if (!state.guest()) return true
  state.setSignInOpen(true)
  return false
}

/** Discover, the feed a signed-out visitor starts on. */
export const DISCOVER_FEED = 'at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.generator/whats-hot'
