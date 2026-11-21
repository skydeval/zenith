import {defineConfig} from 'vite'
import solid from 'vite-plugin-solid'

// The dev server must answer on 127.0.0.1:5180 exactly: the loopback OAuth
// client's redirect URI is built from that origin.
export default defineConfig({
  plugins: [solid()],
  server: {host: '127.0.0.1', port: 5180, strictPort: true},
  preview: {host: '127.0.0.1', port: 5180, strictPort: true},
  build: {target: 'es2022'},
})
