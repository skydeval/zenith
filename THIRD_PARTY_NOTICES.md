# Third-party notices

Zenith is licensed under the Apache License 2.0 (see `LICENSE`). It includes
files from other projects, which keep their own licenses.

## Bluesky Social app (MIT)

From https://github.com/bluesky-social/social-app. Some of these files have
been changed for Zenith.

- `lexicons/`: every lexicon definition.
- These files in `core/`:

  - `core/env/common.ts`
  - `core/env/index.web.ts`
  - `core/features/followingV2/home/api/following.ts`
  - `core/features/followingV2/home/queries/followingSnapshot.ts`
  - `core/features/profileLinks/providers.ts`
  - `core/features/profileLinks/record.ts`
  - `core/features/profileLinks/safelink.ts`
  - `core/features/profileLinks/types.ts`
  - `core/lib/api/computeCid.ts`
  - `core/lib/api/index.ts`
  - `core/lib/api/resolve.ts`
  - `core/lib/api/upload-blob.web.ts`
  - `core/lib/async/cancelable.ts`
  - `core/lib/async/timeout.ts`
  - `core/lib/async/until.ts`
  - `core/lib/at-card.ts`
  - `core/lib/constants.ts`
  - `core/lib/gif-alt-text.ts`
  - `core/lib/jwt.ts`
  - `core/lib/lexClient.ts`
  - `core/lib/link-meta/link-meta.ts`
  - `core/lib/link-meta/resolve-short-link.ts`
  - `core/lib/media/manip.web.ts`
  - `core/lib/media/util.ts`
  - `core/lib/media/video/compress.web.ts`
  - `core/lib/media/video/constants.ts`
  - `core/lib/media/video/errors.ts`
  - `core/lib/media/video/mediabunny.ts`
  - `core/lib/media/video/multipart/aggregateProgress.ts`
  - `core/lib/media/video/multipart/api.ts`
  - `core/lib/media/video/multipart/constants.ts`
  - `core/lib/media/video/multipart/planParts.ts`
  - `core/lib/media/video/multipart/readChunk.web.ts`
  - `core/lib/media/video/multipart/upload.ts`
  - `core/lib/media/video/multipart/uploadPart.ts`
  - `core/lib/media/video/multipart/uploadParts.ts`
  - `core/lib/media/video/multipart/utils.ts`
  - `core/lib/media/video/upload.shared.ts`
  - `core/lib/media/video/upload.ts`
  - `core/lib/media/video/util.ts`
  - `core/lib/moderation.ts`
  - `core/lib/network-error.ts`
  - `core/lib/strings/bidi.ts`
  - `core/lib/strings/display-names.ts`
  - `core/lib/strings/embed-player.ts`
  - `core/lib/strings/errors.ts`
  - `core/lib/strings/handles.ts`
  - `core/lib/strings/rich-text-manip.ts`
  - `core/lib/strings/starter-pack.ts`
  - `core/lib/strings/url-helpers.ts`
  - `core/lib/type-guards.ts`
  - `core/lib/xrpc-error.ts`
  - `core/locale/helpers.ts`
  - `core/locale/languages.ts`
  - `core/screens/Onboarding/util.ts`
  - `core/state/queries/index.ts`
  - `core/state/queries/notifications/grouped/hydrate.ts`
  - `core/state/queries/notifications/grouped/membership.ts`
  - `core/state/queries/notifications/grouped/types.ts`
  - `core/state/queries/notifications/util.ts`
  - `core/state/queries/postgate/util.ts`
  - `core/state/queries/preferences/const.ts`
  - `core/state/queries/resolve-link.ts`
  - `core/state/queries/threadgate/util.ts`
  - `core/state/queries/usePostThread/const.ts`
  - `core/state/queries/usePostThread/types.ts`
  - `core/state/queries/usePostThread/utils.ts`
  - `core/state/queries/util.ts`
  - `core/state/session/additional-moderation-authorities.ts`
  - `core/state/session/clients.ts`
  - `core/state/session/moderation.ts`
  - `core/state/session/session-data.ts`
  - `core/storage/hooks/dev-mode.ts`
  - `core/types/bsky/index.ts`
  - `core/types/bsky/post.ts`
  - `core/types/bsky/profile.ts`
  - `core/types/bsky/starterPack.ts`
  - `core/view/com/composer/drafts/state/logger.ts`
  - `core/view/com/composer/drafts/state/storage.web.ts`
  - `core/view/com/composer/state/video.ts`
  - `core/view/com/composer/state/videoProgress.ts`
  - `core/view/com/composer/videos/metadata.web.ts`

```
Copyright 2023–2026 Bluesky Social PBC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## kryphocron (MPL-2.0)

`vendor/kryphocron-web/` is a prebuilt package from kryphocron, licensed under
the Mozilla Public License 2.0 (https://mozilla.org/MPL/2.0/). Its source and
provenance are listed in `vendor/kryphocron-web/VERSION.md`.
