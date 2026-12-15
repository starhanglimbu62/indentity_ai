import Head from 'next/head'
import { useRouter } from 'next/router'
import { DEFAULT_SITE_URL, SITE_NAME, canonicalUrl, getSeo } from '../lib/seo.mjs'

export default function Seo() {
  const router = useRouter()
  const seo = getSeo(router.pathname)
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL
  const url = canonicalUrl(seo.path, siteUrl)
  const image = canonicalUrl('/og-image.png', siteUrl)
  const indexable = !seo.noindex

  const jsonLd = indexable
    ? {
        '@context': 'https://schema.org',
        '@graph': [
          { '@type': 'Organization', name: SITE_NAME, url: canonicalUrl('/', siteUrl) },
          { '@type': 'WebSite', name: SITE_NAME, url: canonicalUrl('/', siteUrl) },
        ],
      }
    : null

  return (
    <Head>
      <title>{seo.title}</title>
      <meta name="description" content={seo.description} />
      <meta name="theme-color" content="#0F172A" />
      <meta name="robots" content={indexable ? 'index, follow' : 'noindex, nofollow'} />
      <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
      <meta property="og:site_name" content={SITE_NAME} />
      <meta property="og:type" content="website" />
      <meta property="og:title" content={seo.title} />
      <meta property="og:description" content={seo.description} />
      <meta property="og:image" content={image} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={seo.title} />
      <meta name="twitter:description" content={seo.description} />
      <meta name="twitter:image" content={image} />
      {indexable && <link rel="canonical" href={url} />}
      {indexable && <meta property="og:url" content={url} />}
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
    </Head>
  )
}
