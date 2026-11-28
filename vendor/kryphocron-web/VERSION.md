# kryphocron-web (vendored build)

Prebuilt browser package for encoding `tools.kryphocron.feed.postPrivate`
records in the client. Built from kryphocron's `wasm/` directory, so the
app's build needs no Rust toolchain.

## Provenance

| | |
|---|---|
| kryphocron tag | `v0.4.5` |
| kryphocron commit | `bba2119e5bdbb32e42cb9c2d283cdbea86d14490` |
| Source | `git archive v0.4.5` (a clean export of the tag) |
| wasm-bindgen-cli | 0.2.129 (matches `wasm-bindgen` in `wasm/Cargo.lock`) |
| binaryen (wasm-opt) | version 132 |

| File | sha256 |
|---|---|
| `kryphocron_web_bg.wasm` (342,850 bytes) | `db1497a72c69f683279161650a31b97057af758ad866958020f5afad641e603a` |
| `kryphocron_web.js` | `0bf6406c8f929a93d885394b2db74b3e77457f3fb0a0863ae329a1e58bfab4bf` |
| `kryphocron_web.d.ts` | `c946dd45a8ee32ccd55a3aa03d6be8a51b7a0fa25e24781c3200e884ebb1cfb4` |
| `kryphocron_web_bg.wasm.d.ts` | `a45f5ba55a426757d55e69b7d478af4bd2402dc338bbca317fa927dda572a0c1` |

These four files are exactly as wasm-bindgen and wasm-opt emitted them.
`package.json` is hand-written, because wasm-bindgen doesn't emit one.

## Build command

From a clean export of the tag, in its `wasm/` directory:

```sh
./build.sh web
```

which runs:

```sh
cargo build --release --target wasm32-unknown-unknown --locked
wasm-bindgen --target web --out-dir pkg-web \
  target/wasm32-unknown-unknown/release/kryphocron_web.wasm
wasm-opt -Oz --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
  pkg-web/kryphocron_web_bg.wasm -o pkg-web/kryphocron_web_bg.wasm
```

## Usage

An ES module with an async default `init()`. Load it lazily when a post is
encoded:

```ts
const { default: init, preparePrivatePost } = await import('…/vendor/kryphocron-web/kryphocron_web.js');
await init(); // fetches kryphocron_web_bg.wasm next to the .js
const fields = JSON.parse(
  preparePrivatePost(did, 'tools.kryphocron.feed.postPrivate', rkey,
    JSON.stringify({ text, facets, embed }), Math.floor(Date.now() / 1000)),
);
// Merge `fields` into the record and leave out text/facets/embed. Then write
// it at exactly this did + collection + rkey.
```

## Plain JavaScript build

`kryphocron_web_bg.wasm2js.js` is the same `.wasm` converted to JavaScript
with binaryen's `wasm2js`, for engines without WebAssembly, and
`kryphocron_web_native.js` is its glue. Both are generated; don't edit them.

## Refreshing for a new tag

1. Export and build the new tag as above.
2. Copy the four files from `pkg-web/` over these, and bump `version` in
   `package.json`.
3. Update this file's tables.

Make sure `wasm-bindgen-cli` matches the `wasm-bindgen` version in that
tag's `wasm/Cargo.lock`, or the glue and the module won't match.
