import { defineConfig } from 'vite'
import { copyFileSync, existsSync } from 'node:fs'
import { siteFiles, jsonLd, siteEnv } from './tools/site-files.mjs'

/* Search settings are driven by two environment variables:
     SITE_URL        the production address, e.g. https://www.example.co.uk
     SITE_INDEXABLE  "true" only on the live production site
   Leave both unset for previews: the build then blocks indexing. */
export default defineConfig(() => {
  const env = siteEnv(process.env)
  return {
    define: {
      'import.meta.env.VITE_SITE_URL': JSON.stringify(env.siteUrl),
      'import.meta.env.VITE_INDEXABLE': JSON.stringify(String(env.indexable)),
    },
    plugins: [{
      name: 'watts-site-files',
      transformIndexHtml: () => [{ tag: 'script', attrs: { type: 'application/ld+json' }, children: jsonLd(env), injectTo: 'head' }],
      generateBundle() {
        for (const [fileName, source] of Object.entries(siteFiles(env))) this.emitFile({ type: 'asset', fileName, source })
      },
      // Unknown addresses get this page with a real 404 status; the app shows "Page not found".
      closeBundle() { if (existsSync('dist/index.html')) copyFileSync('dist/index.html', 'dist/404.html') },
    }],
  }
})
