import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';

// The version in the menu: the commit this is built from. Cloudflare names it, elsewhere git knows.
function commit() { try { return (process.env.WORKERS_CI_COMMIT_SHA || execSync('git rev-parse HEAD', { stdio: 'pipe' }).toString()).slice(0, 6); } catch { return 'dev'; } }

// Shaders are strings, which a minifier leaves alone: take out their comments and spare white space.
const shaders = {
  name: 'shaders', apply: 'build',
  transform(code, id) {
    if (!id.endsWith('/src/shaders.js')) return;
    return { code: code.replace(/\/\/.*$/gm, '').replace(/^[ \t]+/gm, '').replace(/[ \t]+$/gm, '').replace(/\n{2,}/g, '\n'), map: null };
  },
};

// for trying it on other devices, also through a proxy
const open = { host: true, port: 8000, strictPort: true, allowedHosts: ['.exe.xyz'] };

export default defineConfig({
  plugins: [shaders],
  define: { __VERSION__: JSON.stringify(commit()) },
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  server: open,
  preview: open,
});
