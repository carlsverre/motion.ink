import { defineConfig } from 'vite';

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
  build: { target: 'es2022', modulePreload: { polyfill: false } },
  server: open,
  preview: open,
});
