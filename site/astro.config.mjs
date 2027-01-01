import { defineConfig } from 'astro/config';

export default defineConfig({
  base: process.env.DIGEST_BASE_PATH || '/',
  trailingSlash: 'always',
  build: { inlineStylesheets: 'never' },
});
