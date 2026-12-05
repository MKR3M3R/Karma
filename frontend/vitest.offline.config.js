import { mergeConfig } from 'vite'
import base from './vite.config.js'

// The same suite as `npm test`, with the network switched off (src/offline-setup.js).
// Four files are left out because what they test is talking to a server (the sync banner, the
// connection dot, media upload to a server, the Settings > Server & sync rows): with the network
// down they would assert the opposite of what they exist to check. Everything else runs.
const NEEDS_A_SERVER = [
  'src/components/TabBar.test.jsx',
  'src/lib/media-sync.test.js',
  'src/views/Settings.server-sync.test.jsx',
  'src/views/settings-pages.test.jsx',
]
export default mergeConfig(typeof base === 'function' ? base({ mode: 'test', command: 'serve' }) : base, {
  test: { setupFiles: ['./src/test-setup.js', './src/offline-setup.js'], exclude: ['**/node_modules/**', ...NEEDS_A_SERVER] },
})
