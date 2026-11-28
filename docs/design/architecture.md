# Architecture

Zenith is a single-page app built with [SolidJS](https://www.solidjs.com/) and
[Vite](https://vite.dev/). It talks to the network with the AT Protocol
libraries; there's no server of its own beyond static hosting.

## Folders

| Folder        | What's in it                                                   |
| ------------- | -------------------------------------------------------------- |
| `src/`        | The app: screens, components, state and styles                 |
| `core/`       | Shared protocol and data code (feeds, posting, moderation)     |
| `shims/`      | Small stand-ins that let `core/` run without its usual runtime |
| `lexicons/`   | AT Protocol schema files; `npm run lexicons` turns them into types |
| `public/`     | Files served as they are: icons and embed pages                |
| `functions/`  | Edge functions for the hosting platform                        |
| `vendor/`     | Prebuilt libraries                                             |

Code in `src/` imports `core/` through the `#/` alias. When a `core/` module
expects something Zenith doesn't use, `vite.config.ts` swaps in the matching
file from `shims/`.

## Inside `src/`

- `screens/`: one file per page (Home, Thread, Profile, Notifications, ...).
- `components/`: pieces shared between screens (post cards, the composer,
  menus, media players).
- `state/`: app state as Solid signals and stores, one module per concern.
- `lib/`: pure helpers, each with its own tests.

## Data

Reads go through the signed-in account's server, which forwards them to an
AppView. Writes go to the account's own repository. Each screen asks for what
it shows.

Most settings, and the deck, are kept on the device for each account.
