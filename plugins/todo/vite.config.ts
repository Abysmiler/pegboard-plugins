import { defineConfig } from 'vite';

// The same settings as the template (relative paths, no inlined files); see template/vite.config.ts. Vite turns JSX
// into React calls by itself (tsconfig.json says react-jsx), so no React plugin is needed.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    target: 'es2023',
    // The licenses of the bundled libraries (React is MIT, React Aria Apache-2.0) go into the ZIP as licenses.md.
    license: { fileName: 'licenses.md' },
  },
});
