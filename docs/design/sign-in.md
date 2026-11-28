# Sign-in

Zenith signs in with AT Protocol OAuth: the account's own server shows the
sign-in page, and Zenith never sees the password.

## Client documents

OAuth identifies an app by a client document.

- **Local development:** on `127.0.0.1` Zenith uses the loopback client, so
  nothing needs hosting.
- **A hosted build:** Zenith uses `https://<your-site>/client-metadata.json`.
  Serve one at the root of your site:

```json
{
  "client_id": "https://example.com/client-metadata.json",
  "client_name": "Your app's name",
  "client_uri": "https://example.com",
  "redirect_uris": ["https://example.com/"],
  "scope": "atproto transition:generic transition:email transition:chat.bsky",
  "grant_types": ["authorization_code", "refresh_token"],
  "response_types": ["code"],
  "token_endpoint_auth_method": "none",
  "application_type": "web",
  "dpop_bound_access_tokens": true
}
```

Replace `example.com` with your site. Use your own name for `client_name`; see
[TRADEMARKS.md](../../TRADEMARKS.md).

## Hosting

`npm run build` writes a static site to `dist/`. Any static host works if it
serves `index.html` for every path that isn't a file, since the app routes in
the browser. The edge function in `functions/` is for Cloudflare Pages; on
other hosts the app does without it.

## Sessions

Sessions are kept in the browser. Several tabs share them, and a sign-in that
can't finish within 15 seconds gives up rather than holding the other tabs.
