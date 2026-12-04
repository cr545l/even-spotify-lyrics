import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: {
    port: 5177, strictPort: true,
    // The development server must never serve Spotify credentials or Hecaton state.
    fs: { deny: ['**/.local/**', '**/.hecaton/**', '**/.env*', '**/.git/**', '**/*.{crt,pem}'] },
  },
  build: { target: 'es2022' },
});
