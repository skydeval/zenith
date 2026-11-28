# Zenith

Zenith is a web client for Bluesky. It runs in the browser and works as a deck
of columns on wide screens or as a phone layout on narrow ones.

It's live at [atzenith.social](https://atzenith.social).

## Features

- Home, feeds, lists, threads, profiles, search and notifications
- Chat
- A composer with drafts, images, video, GIFs and link cards
- Labels, content warnings, mutes, blocks and reports
- Several accounts at once
- Backdrops, themes and adjustable text size
- Keyboard and screen reader support

## Building

You need Node 24.

```sh
npm install
npm run lexicons   # generate the API types into src/lexicons
npm run dev        # start the dev server
```

Open the dev server at `http://127.0.0.1:<port>` (not `localhost`), so sign-in
uses the local development client.

Other scripts:

| Script              | What it does                    |
| ------------------- | ------------------------------- |
| `npm run build`     | Build the site into `dist/`     |
| `npm run typecheck` | Check types                     |
| `npm test`          | Run the tests                   |

To host a build, see [Sign-in](docs/design/sign-in.md).

## Docs

Design notes are in [docs/design](docs/design/README.md). Changes are listed in
[CHANGELOG.md](CHANGELOG.md).

## License

Zenith is licensed under the [Apache License 2.0](LICENSE). The name is covered
separately; see [TRADEMARKS.md](TRADEMARKS.md). Files from other projects keep
their own licenses, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
