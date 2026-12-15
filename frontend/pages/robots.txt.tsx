import type { GetServerSideProps } from 'next'
import { DEFAULT_SITE_URL } from '../src/lib/seo.mjs'

function Robots() {
  return null
}

export const getServerSideProps: GetServerSideProps = async ({ res }) => {
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/$/, '')
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /dashboard',
    'Disallow: /credentials',
    'Disallow: /requests',
    'Disallow: /identity',
    'Disallow: /verification',
    'Disallow: /bank/dashboard',
    'Disallow: /bank/request',
    'Disallow: /bank/requests',
    'Disallow: /bank/login',
    'Disallow: /login',
    'Disallow: /register',
    `Sitemap: ${siteUrl}/sitemap.xml`,
    '',
  ].join('\n')

  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.write(body)
  res.end()

  return { props: {} }
}

export default Robots
