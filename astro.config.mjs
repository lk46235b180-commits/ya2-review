// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

export default defineConfig({
  site: 'https://wheelchairpicks.pages.dev',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  integrations: [
    sitemap({
      // Exclude noindex affiliate redirect routes from the SEO sitemap.
      filter: (page) => !page.includes('/go/'),
    }),
  ],
});
