# Setup

## Running it locally

You need Node 24.

```sh
npm install
npm run lexicons   # generate the API types into src/lexicons
npm run dev        # start the dev server
```

Open the dev server at `http://127.0.0.1:<port>`, not `localhost`, so sign-in
uses the local development client.

## Scripts

| Script              | What it does                |
| ------------------- | --------------------------- |
| `npm run build`     | Build the site into `dist/` |
| `npm run typecheck` | Check types                 |
| `npm test`          | Run the tests               |

## Hosting

`npm run build` writes a static site to `dist/`. To put it online:

1. Serve `dist/` from any static host that answers every path that isn't a
   file with `index.html`.
2. Add a `client-metadata.json` at the root of your site, so accounts can
   sign in. [Sign-in](design/sign-in.md) shows what goes in it.
3. Give your copy its own name; see [TRADEMARKS.md](../TRADEMARKS.md).
