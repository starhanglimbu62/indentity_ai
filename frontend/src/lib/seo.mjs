/**
 * @typedef {{ title: string; description: string; path: string; noindex: boolean }} SeoEntry
 */

export const SITE_NAME = 'IdentityAI'
export const DEFAULT_SITE_URL = 'http://127.0.0.1:3000'
export const PUBLIC_ROUTES = ['/', '/bank']

/** @type {Record<string, SeoEntry>} */
export const PAGE_SEO = {
  '/': {
    title: 'IdentityAI — Privacy-first digital identity',
    description:
      'Prove what matters without revealing everything else. Create a reusable identity, approve each request, and share only the result a bank needs.',
    path: '/',
    noindex: false,
  },
  '/bank': {
    title: 'Bank verification portal · IdentityAI',
    description:
      'Request privacy-preserving identity verification from customers. IdentityAI returns only the verified claim, never raw identity data.',
    path: '/bank',
    noindex: false,
  },
  '/login': {
    title: 'Log in · IdentityAI',
    description: 'Access your IdentityAI identity workspace.',
    path: '/login',
    noindex: true,
  },
  '/register': {
    title: 'Create account · IdentityAI',
    description: 'Create a reusable, privacy-first digital identity with IdentityAI.',
    path: '/register',
    noindex: true,
  },
  '/dashboard': {
    title: 'Dashboard · IdentityAI',
    description: 'Your identity status, account reference, requests, and credentials.',
    path: '/dashboard',
    noindex: true,
  },
  '/dashboard/notifications': {
    title: 'Notifications · IdentityAI',
    description: 'Requests and results that need your attention.',
    path: '/dashboard/notifications',
    noindex: true,
  },
  '/credentials': {
    title: 'Credentials · IdentityAI',
    description: 'Your verified credentials and their status.',
    path: '/credentials',
    noindex: true,
  },
  '/requests': {
    title: 'Requests · IdentityAI',
    description: 'Review and manage bank verification requests.',
    path: '/requests',
    noindex: true,
  },
  '/identity/upload': {
    title: 'Verify identity · IdentityAI',
    description: 'Upload an identity document to create a reusable credential.',
    path: '/identity/upload',
    noindex: true,
  },
  '/verification/consent/[id]': {
    title: 'Consent · IdentityAI',
    description: 'Review and approve a bank verification request.',
    path: '/verification/consent',
    noindex: true,
  },
  '/verification/result/[id]': {
    title: 'Verification result · IdentityAI',
    description: 'The status of your verification request.',
    path: '/verification/result',
    noindex: true,
  },
  '/bank/login': {
    title: 'Bank sign in · IdentityAI',
    description: 'Sign in to the IdentityAI bank portal.',
    path: '/bank/login',
    noindex: true,
  },
  '/bank/dashboard': {
    title: 'Bank dashboard · IdentityAI',
    description: 'Your bank verification requests and their status.',
    path: '/bank/dashboard',
    noindex: true,
  },
  '/bank/request': {
    title: 'New verification request · IdentityAI',
    description: 'Create a verification request from a customer account reference.',
    path: '/bank/request',
    noindex: true,
  },
  '/bank/requests/[id]': {
    title: 'Request details · IdentityAI',
    description: 'Status and details for a verification request.',
    path: '/bank/requests',
    noindex: true,
  },
  '/404': {
    title: 'Page not found · IdentityAI',
    description: 'The page you requested does not exist.',
    path: '/404',
    noindex: true,
  },
  '/500': {
    title: 'Something went wrong · IdentityAI',
    description: 'The page could not be loaded.',
    path: '/500',
    noindex: true,
  },
}

const PRIVATE_PREFIXES = [
  ['/verification/consent/', '/verification/consent/[id]'],
  ['/verification/result/', '/verification/result/[id]'],
  ['/bank/requests/', '/bank/requests/[id]'],
]

/** @param {string} [pathname] */
export function normalisePath(pathname) {
  if (!pathname) return '/'
  const withoutQuery = pathname.split('?')[0].split('#')[0] || '/'
  if (withoutQuery === '/') return '/'
  return withoutQuery.endsWith('/') ? withoutQuery.slice(0, -1) : withoutQuery
}

/** @param {string} [pathname] */
export function getSeo(pathname) {
  const path = normalisePath(pathname)
  if (PAGE_SEO[path]) return PAGE_SEO[path]
  for (const [prefix, key] of PRIVATE_PREFIXES) {
    if (path.startsWith(prefix)) return PAGE_SEO[key]
  }
  return {
    title: 'Page not found · IdentityAI',
    description: 'The page you requested does not exist.',
    path,
    noindex: true,
  }
}

/** @param {string} [pathname] */
export function isIndexable(pathname) {
  return getSeo(pathname).noindex === false
}

/**
 * @param {string | undefined} pathname
 * @param {string} [siteUrl]
 */
export function canonicalUrl(pathname, siteUrl = DEFAULT_SITE_URL) {
  const base = (siteUrl || DEFAULT_SITE_URL).replace(/\/$/, '')
  const path = normalisePath(pathname)
  return path === '/' ? `${base}/` : `${base}${path}`
}
