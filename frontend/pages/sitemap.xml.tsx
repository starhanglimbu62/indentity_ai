import type { GetServerSideProps } from 'next'
import { DEFAULT_SITE_URL, PUBLIC_ROUTES } from '../src/lib/seo.mjs'

function Sitemap() {
  return null
}

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, '')
  const urls = PUBLIC_ROUTES.map((path) => {
    const loc = path === '/' ? `${siteUrl}/` : `${siteUrl}${path}`
    return `  <url><loc>${loc}</loc></url>`
  }).join('\n')

  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    '</urlset>',
    '',
  ].join('\n')

  res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  res.write(body)
  res.end()

  return { props: {} }
}

export default Sitemap
