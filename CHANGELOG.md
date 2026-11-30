# Changelog

All notable changes to Zenith are listed here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and Zenith uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Link cards in the composer: the first link in a post gets a card with the
  page's title, description and picture, shown as it will be posted. It stays
  put while you write and add other links, until you remove it with its ✕. A
  link to a Bluesky post becomes a quote of it.
- Link cards: Zenith links to posts, profiles, lists, feeds and starter packs
  unfurl in Discord and other chat apps, with the post's text and pictures,
  the profile's picture, or the list's picture, edged in Zenith's sun yellow.
- List pictures: add, change or remove a list's picture. The list editor is
  cleaner, with "who can see it" as a dropdown, what the list does as two
  cards, and counts on the name and description.
- Notifications show small pictures of the post they're about.
- Profiles and hover cards say which way a block goes, on its own line: "You
  blocked this account", "This account is blocking you", or both.
- The notification count goes up to 999+.
- Umbrae live status: in Edit profile → Umbrae, share a link to where you're
  live for 30 minutes to 4 hours. It shows as "Live" on your Umbrae profile,
  only to the people who can see that profile.
- Umbrae pinned post: pin one of your posts to your Umbrae profile from its
  menu. It shows only to people who can see that post.
- Umbrae profile content labels, set in Edit profile → Umbrae.
- Umbrae vouches: vouch for an account to your followers, a group or a
  community from its profile menu. People in that audience see "Vouched for
  by …" on the profile while its handle and name stay the same.
- Umbrae starter packs: make one from a shared Umbrae user list, for the
  same people who can see the list, with Follow all. A list made for starter
  packs lets the people on it leave themselves out.
- Umbrae feeds: in Feeds, make a feed of the Umbrae posts of your followers,
  a group or a community. Only that audience sees it, and each person sees
  the posts they can see.

### Changed

- Thread Lens is on by default. You can still switch it off in a thread's
  menu, and that choice is kept.
- Thread Lens placeholders for posts blocked through a list name the list.
- A reply you send opens in the column you wrote it in.
- A video you're watching pops out into a floating player when you scroll
  away from it, by default. It can be turned off in Content and media.
- Share links point at atzenith.social.
- Quoted videos, GIFs and players take their own clicks and right-click menus,
  instead of opening the quoted post.
- Error messages clear themselves, after twice as long as an ordinary message.
  Like any message, they wait while the pointer or focus is on them.
- Notifications are marked seen by the site's clock, so a computer whose clock
  is off no longer leaves the bell counting.

### Fixed

- A thread whose earlier post is from someone you muted no longer looks as
  if nothing came before: that post shows a cover with Show, as on Bluesky.
- On a post with quotes turned off, the quote count sits by its button again.
- The report form's reasons stack in a list again, instead of running off the
  side of the dialog.
- A profile opened as Zenith starts picks up mutes and blocks from your lists
  once they've loaded.
- Adding people to a group or list finds an account by its exact handle even
  when search doesn't know it yet.
- A post you've just sent, opened from "Posted", says Loading until it's ready
  instead of "This post was deleted".
- A video or YouTube player stops when you open something on top of its post
  in the same column, such as the quoted post it's in.
- A muted account's profile and hover card say so: "You muted this account",
  or the mute list it came through.
- The notification bell clears as soon as notifications are marked seen,
  including with a long list or a live Notifications column open.
- The video thumbnail in the composer no longer flickers while you type its
  alt text.
- A sign-in request that hangs gives up after 15 seconds, so one tab can't hold
  up the others, and start-up shows the sign-in page after 20 seconds instead
  of waiting forever.
- An error while drawing the page shows what went wrong and a Reload button,
  not a blank page.
- Across a block, profiles show only the handle and pronouns, with no labels.
- Typing in the people editor no longer makes its column flash.
- Shared links to lists, feeds, short starter pack links and support pages
  open in Zenith.

## [0.1.0] - 2026-11-28

The first release of Zenith, a Bluesky client built as a deck.

### Added

- **A deck of columns.** Home, feeds, notifications, threads, profiles, search,
  chat and drafts in resizable columns side by side, with a menu column for
  your feeds. Anything you open gets a new column beside the one you were
  reading. Columns can be pinned, moved and closed in groups, and they slide in
  and out. On narrow screens Zenith becomes a phone layout with tabs.
- **Quick and steady.** Built with SolidJS, so only what changed is redrawn.
  Likes, reposts and follows show the moment you press them, and the threads
  and profiles you're likely to open next are fetched ahead of time.
- **Thread Lens.** Shows the conversation around posts from people you've
  blocked or who've blocked you, and around deleted posts.
- **Backdrops and themes.** Gradient backdrops that bring their own colours, a
  seasonal backdrop, a fine grain, your own custom backdrop, and buttons and
  badges that can take on its colours, in light, dim and dark.
- **Label colours.** Each labeler's labels in their own colour and look, and
  labels that say who gave them.
- **Hover cards** on every name and avatar: profile, pronouns and "Follows
  you".
- **Video.** Zenith's own player for uploaded and YouTube videos: captions,
  loop, volume, save, and a pop-out player that keeps playing while you scroll.
- **Composer.** Bold, italic, strikethrough and code shown as you type; up to
  ten pictures as a gallery or carousel; video; a GIF picker; an emoji picker;
  alt text in one panel; threads of several posts; drafts; and who can reply
  and quote.
- **Posts.** Bold, italic, strikethrough and code blocks with a copy button;
  `||spoilers||` covered until pressed; the joined date on posts and profiles.
- **Pronouns and plural systems.** Pronoun sets on profiles, posts and hover
  cards, and fronters shown on what a system posts.
- **Profiles.** Links under the bio, media and video grids, and pictures that
  open with their descriptions.
- **Notifications** with filters, new ones sliding in, and replies that say
  what they answer.
- **Chat,** including group chats and reactions with any emoji.
- **Moderation.** Labels, content warnings, mutes, muted words, blocks,
  reports and labeler subscriptions, with labelers in the order you choose.
- **Several accounts at once,** switched from the top bar.
- **Right-click menus** for posts, links, images and video.
- **Accessibility throughout,** built to WCAG Level AA: full keyboard use with
  J and K between posts, screen reader support, reduced motion, larger text and
  higher contrast.
