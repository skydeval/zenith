import {fileURLToPath} from 'node:url'

import {defineConfig} from 'vite'
import solid from 'vite-plugin-solid'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/*
 * the shared React-free modules are imported in place from
 * ./src through the `#/` alias, never copied. A few app-wide
 * modules they touch are swapped for small app-side stand-ins in shims/.
 * Exact-match aliases come first so they win over the general `#/` one.
 */
const SHARED_SRC = here('./src/')

const exact = (from: string, to: string) => ({find: new RegExp(`^${from.replace(/[/.]/g, '\\$&')}$`), replacement: to})

export default defineConfig(({mode}) => {
  const dev = mode === 'development'
  return {
    plugins: [solid()],
    resolve: {
      alias: [
        exact('#/logger', here('shims/logger.ts')),
        exact('#/alf/themes', here('shims/alf-themes.ts')),
        exact('#/state/session', here('shims/session.ts')),
        exact('#/state/session/network', here('shims/session.ts')),
        exact('#/state/queries/pds-detection', here('shims/pds-detection.ts')),
        exact('#/features/followingV2/home/api/home', here('shims/home-feed-api.ts')),
        exact('#/storage', here('shims/storage.ts')),
        exact('#/state/persisted', here('shims/persisted.ts')),
        exact('#/horizon/private/encoder', here('shims/encoder.ts')),
        exact('#/state/gallery', here('shims/gallery.ts')),
        exact('#/components/Toast', here('shims/toast.ts')),
        exact('#/state/queries/threadgate', here('shims/threadgate.ts')),
        exact('#/state/queries/post-feed', here('shims/query-keys.ts')),
        exact('#/state/queries/profile', here('shims/profile-query.ts')),
        exact('#/lexicons', here('src/lexicons/index.ts')),
        {find: /^#\/(.*)$/, replacement: `${SHARED_SRC}$1`},
        exact('react', here('shims/react.ts')),
        exact('react-native', here('shims/react-native.ts')),
        exact('@lingui/core', here('shims/lingui-core.ts')),
        exact('@lingui/core/macro', here('shims/lingui-core.ts')),
        exact('@tanstack/react-query', here('shims/react-query.ts')),
        /* psl imports Node's built-in; the npm package is the same code for browsers. */
        exact('punycode', here('node_modules/punycode/punycode.es6.js')),
      ],
      /*
       * Shared files resolve their packages from this app, not from a
       * the shared code/node_modules that may not exist.
       */
      dedupe: [
        '@atproto/common-web',
        '@atproto/lex',
        '@atproto/syntax',
        '@bsky.app/alf',
        '@bsky/sdk',
        '@ipld/dag-cbor',
        'idb-keyval',
        'js-sha256',
        'multiformats',
        'nanoid',
        '@tanstack/query-core',
        'psl',
        'tlds',
        'unicode-segmenter',
      ],
      /* the shared platform files: the web variant wins, as in its own web build. */
      extensions: ['.web.ts', '.web.tsx', '.ts', '.tsx', '.mjs', '.js', '.json'],
    },
    /*
     * esbuild would read the shared tsconfig beside the shared files, which
     * extends the React Native config. A fixed one keeps both trees alike;
     * it must be a string, since Vite still loads tsconfig files when given
     * an object.
     */
    esbuild: {tsconfigRaw: JSON.stringify({compilerOptions: {target: 'es2022', useDefineForClassFields: true}})},
    define: {
      __DEV__: JSON.stringify(dev),
      'process.env': JSON.stringify({EXPO_PUBLIC_ENV: dev ? 'development' : 'production'}),
    },
    server: {
      host: '127.0.0.1',
      port: 5180,
      strictPort: true,
      fs: {allow: [here('.'), SHARED_SRC]},
    },
    preview: {host: '127.0.0.1', port: 5180, strictPort: true},
    /* State tests need no DOM; vite-plugin-solid would default to jsdom. */
    test: {environment: 'node', setupFiles: ['./test-setup.ts']},
    build: {target: 'es2022'},
  }
})
