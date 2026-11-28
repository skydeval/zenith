/*
 * Umbrae's build switch (Umbrae design §1). Off by default: with it off,
 * Horizon builds and behaves as `main` does, with no extra sign-in
 * permissions, no calls to prism's Umbrae methods and no Umbrae UI. The leak
 * guard is the exception and always runs.
 *
 * On, Umbrae still shows only where prism lists `umbrae.read`, the account's
 * PDS supports it, and the session carries its permissions (the runtime gate).
 */

/**
 * Whether this build carries Umbrae. Read as a literal so Expo inlines it.
 */
export const UMBRAE_BUILD: boolean = process.env.EXPO_PUBLIC_UMBRAE === '1'
