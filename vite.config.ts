import {existsSync, readFileSync} from 'node:fs'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'

import {defineConfig, type Plugin} from 'vite'
import solid from 'vite-plugin-solid'

import {fullScope} from './src/lib/oauth-scope'
import {fetchImdbCard} from './core/horizon/link-cards/imdb'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

/* The dev server answers /imdb/<id> as the site's own function does (functions/imdb/[id].ts). */
function imdbOnDev(): Plugin {
  return {
    name: 'imdb-on-dev',
    configureServer(server) {
      server.middlewares.use('/imdb/', (req, res) => {
        const id = (req.url ?? '').replace(/^\//, '').split(/[?#]/)[0]!.toLowerCase()
        void fetchImdbCard(id)
          .catch(() => undefined)
          .then((card) => {
            res.statusCode = card ? 200 : 404
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify(card ?? {error: 'NotFound'}))
          })
      })
    },
  }
}

/*
 * The shared modules in core/ are reached through the `#/` alias. A few
 * app-wide modules they touch are swapped for small app-side stand-ins in
 * shims/.
 */
const SHARED_SRC = here('core/')

/*
 * Shared modules swapped for stand-ins, by their path under core/ (no
 * extension). The swap applies however a file is reached: through `#/`, or
 * by a relative import inside core/ (`../profile`), which an alias alone
 * would miss.
 */
const SWAPS: Record<string, string> = {
  logger: 'shims/logger.ts',
  'alf/themes': 'shims/alf-themes.ts',
  'state/session': 'shims/session.ts',
  'state/session/index': 'shims/session.ts',
  'state/session/network': 'shims/session.ts',
  'state/queries/pds-detection': 'shims/pds-detection.ts',
  'features/followingV2/home/api/home': 'shims/home-feed-api.ts',
  storage: 'shims/storage.ts',
  'storage/index': 'shims/storage.ts',
  'state/persisted': 'shims/persisted.ts',
  'state/persisted/index': 'shims/persisted.ts',
  'horizon/private/encoder': 'shims/encoder.ts',
  'horizon/private/encoder/index': 'shims/encoder.ts',
  'state/gallery': 'shims/gallery.ts',
  'components/Toast': 'shims/toast.ts',
  'components/Toast/index': 'shims/toast.ts',
  'state/queries/threadgate': 'shims/threadgate.ts',
  'state/queries/threadgate/index': 'shims/threadgate.ts',
  'horizon/posting-as/toasts': 'shims/posting-toasts.ts',
  'horizon/session/oauth-client': 'shims/oauth-client.ts',
  'horizon/session/session-death': 'shims/session-death.ts',
  'state/queries/post-feed': 'shims/query-keys.ts',
  'state/queries/profile': 'shims/profile-query.ts',
  'state/cache/post-shadow': 'shims/post-shadow.ts',
  'state/queries/usePostThread/queryCache': 'shims/thread-query-cache.ts',
}

const EXTS = ['.web.ts', '.web.tsx', '.ts', '.tsx', '.mjs', '.js', '.json']

function sharedSwaps(): Plugin {
  const swapFor = (path: string) => {
    if (!path.startsWith(SHARED_SRC)) return undefined
    let rel = path.slice(SHARED_SRC.length)
    for (const ext of EXTS) if (rel.endsWith(ext)) rel = rel.slice(0, -ext.length)
    if (rel === 'lexicons' || rel === 'lexicons/index') return here('src/lexicons/index.ts')
    const shim = SWAPS[rel]
    return shim ? here(shim) : undefined
  }
  return {
    name: 'horizon-shared-swaps',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      /* Vite applies the `#/` alias first, so shared imports arrive as absolute paths. */
      if (source.startsWith(SHARED_SRC)) return swapFor(source) ?? null
      if (source.startsWith('#/')) return swapFor(SHARED_SRC + source.slice(2)) ?? null
      if (!importer || !source.startsWith('.') || !importer.startsWith(SHARED_SRC)) return null
      /* A swapped module needn't exist in core/: its stand-in is found from the plain path. */
      const resolved = await this.resolve(source, importer, {...options, skipSelf: true})
      const shim = swapFor(resolved ? resolved.id.split('?')[0]! : join(dirname(importer), source))
      return shim && existsSync(shim) ? shim : null
    },
  }
}

const exact = (from: string, to: string) => ({find: new RegExp(`^${from.replace(/[/.]/g, '\\$&')}$`), replacement: to})

/*
 * The permissions the app signs in with, written beside the build as
 * oauth-scope.txt: the deploy puts them in the site's sign-in document, so
 * what it declares is always what the app asks for.
 */
function oauthScopeFile(umbrae: boolean): Plugin {
  return {
    name: 'zenith-oauth-scope',
    apply: 'build',
    generateBundle() {
      this.emitFile({type: 'asset', fileName: 'oauth-scope.txt', source: fullScope(umbrae)})
    },
  }
}

export default defineConfig(({mode}) => {
  const dev = mode === 'development'
  const umbrae = dev || process.env.HORIZON_UMBRAE === '1'
  return {
    plugins: [sharedSwaps(), solid(), oauthScopeFile(umbrae), imdbOnDev()],
    resolve: {
      alias: [
        /* The app generates its own lexicons; exact match before the general `#/`. */
        exact('#/lexicons', here('src/lexicons/index.ts')),
        {find: /^#\/(.*)$/, replacement: `${SHARED_SRC}$1`},
        exact('react', here('shims/react.ts')),
        exact('react-native', here('shims/react-native.ts')),
        exact('@react-navigation/native', here('shims/react-navigation.ts')),
        exact('@lingui/core', here('shims/lingui-core.ts')),
        exact('@lingui/core/macro', here('shims/lingui-core.ts')),
        exact('@tanstack/react-query', here('shims/react-query.ts')),
        /* psl imports Node's built-in; the npm package is the same code for browsers. */
        exact('punycode', here('node_modules/punycode/punycode.es6.js')),
      ],
      /*
       * Shared files resolve their packages from this app.
       */
      dedupe: [
        '@atproto/lex-password-session',
        'mediabunny',
        'bcp-47-match',
        'lande',
        '@atproto/common-web',
        '@atproto/lex',
        '@atproto/syntax',
        '@bsky.app/alf',
        '@bsky/sdk',
        '@ipld/dag-cbor',
        'idb-keyval',
        'js-sha256',
        'lodash.chunk',
        'multiformats',
        'nanoid',
        '@tanstack/query-core',
        'psl',
        'tlds',
        'unicode-segmenter',
        'jwt-decode',
        '@atproto/oauth-client-browser',
      ],
      /* Shared platform files: the web variant wins. */
      extensions: EXTS,
    },
    /*
     * esbuild would read the tsconfig beside the shared files, which
     * extends the React Native config. A fixed one keeps both trees alike;
     * it must be a string, since Vite still loads tsconfig files when given
     * an object.
     */
    esbuild: {tsconfigRaw: JSON.stringify({compilerOptions: {target: 'es2022', useDefineForClassFields: true}})},
    define: {
      __DEV__: JSON.stringify(dev),
      /* Shown in Settings > About, so a report says which version it came from: package.json's. */
      __ZENITH_BUILD__: JSON.stringify(dev ? 'dev' : (JSON.parse(readFileSync(here('package.json'), 'utf8')) as {version: string}).version),
      /*
       * Umbrae (hidden posts in groups): on for the dev server, and for a
       * build only when HORIZON_UMBRAE=1 asks for it.
       */
      'process.env': JSON.stringify({
        EXPO_PUBLIC_ENV: dev ? 'development' : 'production',
        EXPO_PUBLIC_UMBRAE: umbrae ? '1' : '0',
        /* The operator's moderation service for Umbrae reports, when the build is given one. */
        ...(process.env.CAIRN_URL ? {EXPO_PUBLIC_CAIRN_URL: process.env.CAIRN_URL} : {}),
      }),
    },
    server: {
      host: '127.0.0.1',
      port: 5180,
      strictPort: true,
      /* The shared source, and its bundled logos (support sites on profile links). */
      fs: {allow: [here('.'), SHARED_SRC]},
    },
    preview: {host: '127.0.0.1', port: 5180, strictPort: true},
    /* State tests need no DOM; vite-plugin-solid would default to jsdom. */
    test: {environment: 'node', setupFiles: ['./test-setup.ts']},
    build: {target: 'es2022'},
  }
})
