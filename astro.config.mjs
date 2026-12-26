// @ts-check
import { defineConfig } from 'astro/config';

// Replace `site` with your production domain when deploying (used for canonical URLs & JSON-LD).
export default defineConfig({
  site: 'https://wheelchairpicks.pages.dev',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
});
