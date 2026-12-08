import { defineConfig } from 'vite'
import { copyFileSync, existsSync } from 'node:fs'
import { siteFiles, jsonLd, siteEnv } from './tools/site-files.mjs'

/* Search settings are driven by two environment variables:
     SITE_URL        the production address, e.g. https://www.example.co.uk
     SITE_INDEXABLE  "true" only on the live production site
   Leave both unset for previews: the build then blocks indexing.

   ENQUIRIES=live turns the callback form on. Any other value (the default)
   builds the design preview: the form can be tried, but nothing is sent and
   the Netlify form is not registered. */
export default defineConfig(() => {
  const env = siteEnv(process.env)
  const demo = process.env.ENQUIRIES !== 'live'
  return {
    define: {
      'import.meta.env.VITE_SITE_URL': JSON.stringify(env.siteUrl),
      'import.meta.env.VITE_INDEXABLE': JSON.stringify(String(env.indexable)),
      'import.meta.env.VITE_DEMO': JSON.stringify(String(demo)),
    },
    plugins: [{
      name: 'watts-site-files',
      transformIndexHtml: {
        order: 'pre',
        handler: (html) => ({
          // In the preview the static Netlify form is left out, so Netlify does not register it.
          html: demo ? html.replace(/\s*<!-- Static copy of the enquiry form[\s\S]*?<\/form>\n/, '\n') : html,
          tags: [
            { tag: 'script', attrs: { type: 'application/ld+json' }, children: jsonLd(env), injectTo: 'head' },
            ...(env.indexable ? [] : [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' }]),
          ],
        }),
      },
      generateBundle() {
        for (const [fileName, source] of Object.entries(siteFiles(env))) this.emitFile({ type: 'asset', fileName, source })
      },
      // Unknown addresses get this page with a real 404 status; the app shows "Page not found".
      closeBundle() { if (existsSync('dist/index.html')) copyFileSync('dist/index.html', 'dist/404.html') },
    }],
  }
})
