import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { TYPES, allRoutes } from '../src/data.js'
import { skipsHub, typePage, productPage, privacyPage, notFound, HOME_META } from '../src/pages.js'
import { siteEnv, robotsTxt, sitemapXml, headersFile, redirectsFile, jsonLd } from '../tools/site-files.mjs'

test('preview builds block indexing', () => {
  for (const e of [{}, { SITE_URL: 'https://www.example.co.uk' }, { SITE_INDEXABLE: 'true' }, { SITE_URL: 'https://www.example.co.uk', SITE_INDEXABLE: 'true', CONTEXT: 'deploy-preview' }, { SITE_URL: 'http://insecure.example', SITE_INDEXABLE: 'true' }]) {
    const env = siteEnv(e)
    assert.equal(env.indexable, false)
    assert.match(robotsTxt(env), /Disallow: \/\n/)
    assert.match(headersFile(env), /X-Robots-Tag: noindex/)
    assert.doesNotMatch(jsonLd(env), /"url"/)
  }
})

test('production build with a confirmed domain allows indexing and uses that domain', () => {
  const env = siteEnv({ SITE_URL: 'https://www.example.co.uk/', SITE_INDEXABLE: 'true', CONTEXT: 'production' })
  assert.equal(env.indexable, true)
  assert.match(robotsTxt(env), /Allow: \/\n/)
  assert.match(robotsTxt(env), /Sitemap: https:\/\/www\.example\.co\.uk\/sitemap\.xml/)
  assert.doesNotMatch(headersFile(env), /noindex/)
  const urls = [...sitemapXml(env).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])
  assert.equal(urls.length, allRoutes().length)
  assert.ok(urls.every((u) => u.startsWith('https://www.example.co.uk/')))
  assert.equal(JSON.parse(jsonLd(env)).url, 'https://www.example.co.uk/')
})

test('headers give robots.txt and sitemap.xml their own content types; every page has a rewrite', () => {
  const h = headersFile(siteEnv({}))
  assert.match(h, /\/robots\.txt\n  Content-Type: text\/plain/)
  assert.match(h, /\/sitemap\.xml\n  Content-Type: application\/xml/)
  const r = redirectsFile()
  for (const route of allRoutes().filter((x) => x !== '/')) assert.ok(r.includes(`${route}  /index.html  200`), route)
  assert.doesNotMatch(r, /\/\*/)
})

test('every page has a unique title and a unique description of sensible length', () => {
  const pages = [HOME_META, skipsHub(), privacyPage(), ...TYPES.flatMap((t) => [typePage(t), ...t.sizes.map((id) => productPage(t, id))])]
  assert.equal(pages.length, allRoutes().length)
  const titles = pages.map((p) => p.title), descs = pages.map((p) => p.desc)
  assert.equal(new Set(titles).size, titles.length, 'titles unique')
  assert.equal(new Set(descs).size, descs.length, 'descriptions unique')
  for (const p of pages) { assert.ok(p.desc.length >= 50 && p.desc.length <= 320, `${p.title}: ${p.desc.length}`) }
  assert.equal(notFound().noindex, true)
})

test('structured data carries only the confirmed details', () => {
  const d = JSON.parse(jsonLd(siteEnv({})))
  assert.deepEqual(Object.keys(d).sort(), ['@context', '@type', 'address', 'name', 'telephone'])
})

test('static Netlify form matches the fields the function sends', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const form = html.match(/<form name="skip-enquiry"[^>]*data-netlify="true"[^>]*>([\s\S]*?)<\/form>/)
  assert.ok(form, 'static form present')
  assert.match(form[0], /netlify-honeypot="bot-field"/)
  const names = [...form[1].matchAll(/name="([^"]+)"/g)].map((m) => m[1]).sort()
  assert.deepEqual(names, ['bot-field', 'name', 'on-the-road', 'phone', 'postcode', 'postcode-area', 'preferred-date', 'skip-size', 'waste-type'])
  assert.doesNotMatch(html + readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'), /mailto:/)
})
