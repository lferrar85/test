/* Builds robots.txt, sitemap.xml, _headers, _redirects and the business
   structured data. Pure functions so they can be tested without a build. */
import { allRoutes, BUSINESS } from '../src/data.js'

export const PREVIEW_URL = 'https://wattsskips.netlify.app'

/* Indexing is allowed only when BOTH a production address is set and
   SITE_INDEXABLE is "true", and never on Netlify deploy previews or branch deploys. */
export function siteEnv(e = {}) {
  const siteUrl = (e.SITE_URL || '').trim().replace(/\/+$/, '')
  const production = !e.CONTEXT || e.CONTEXT === 'production'
  const indexable = e.SITE_INDEXABLE === 'true' && /^https:\/\/[^/]+$/.test(siteUrl) && production
  return { siteUrl: indexable ? siteUrl : '', indexable, baseUrl: indexable ? siteUrl : (e.DEPLOY_PRIME_URL || e.URL || PREVIEW_URL).replace(/\/+$/, '') }
}

export const robotsTxt = (env) => (env.indexable
  ? `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${env.siteUrl}/sitemap.xml\n`
  : `# Preview site: not for indexing.\nUser-agent: *\nDisallow: /\n`)

export const sitemapXml = (env) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${allRoutes().map((r) => `  <url><loc>${env.baseUrl}${r === '/' ? '/' : r}</loc></url>`).join('\n')}\n</urlset>\n`

export const headersFile = (env) => [
  ...(env.indexable ? [] : ['/*', '  X-Robots-Tag: noindex']),
  '/robots.txt', '  Content-Type: text/plain; charset=utf-8',
  '/sitemap.xml', '  Content-Type: application/xml; charset=utf-8',
  '/media/*', '  Cache-Control: public, max-age=604800',
  '',
].join('\n')

/* One rewrite per real page, so unknown addresses fall through to 404.html
   with a true 404 status instead of answering 200. */
export const redirectsFile = () => allRoutes().filter((r) => r !== '/').map((r) => `${r}  /index.html  200`).join('\n') + '\n'

/* Only details confirmed from public listings: name, address, main phone.
   Opening hours are left out until the yard confirms them. */
export const jsonLd = (env) => JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'LocalBusiness',
  name: BUSINESS.name,
  telephone: '+441162667497',
  address: { '@type': 'PostalAddress', streetAddress: BUSINESS.street, addressLocality: BUSINESS.town, postalCode: BUSINESS.postcode, addressCountry: 'GB' },
  ...(env.indexable ? { url: `${env.siteUrl}/`, '@id': `${env.siteUrl}/#business` } : {}),
})

export const siteFiles = (env) => ({
  'robots.txt': robotsTxt(env),
  'sitemap.xml': sitemapXml(env),
  _headers: headersFile(env),
  _redirects: redirectsFile(),
})
