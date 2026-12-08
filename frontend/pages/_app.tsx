import '../styles/globals.css'
import type { AppProps } from 'next/app'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { AuthProvider } from '../src/hooks/useAuth'

const SITE_NAME = 'IdentityAI'
const DEFAULT_TITLE = 'IdentityAI — Privacy-first digital identity'
const DESCRIPTION =
  'Prove what matters without revealing everything else. IdentityAI is a privacy-first, reusable digital identity workspace for people and banks.'

const PAGE_TITLES: Record<string, string> = {
  '/': DEFAULT_TITLE,
  '/login': `Log in · ${SITE_NAME}`,
  '/register': `Create account · ${SITE_NAME}`,
  '/dashboard': `Dashboard · ${SITE_NAME}`,
  '/dashboard/notifications': `Notifications · ${SITE_NAME}`,
  '/credentials': `Credentials · ${SITE_NAME}`,
  '/requests': `Requests · ${SITE_NAME}`,
  '/identity/upload': `Verify identity · ${SITE_NAME}`,
  '/verification/consent/[id]': `Consent · ${SITE_NAME}`,
  '/verification/result/[id]': `Verification result · ${SITE_NAME}`,
  '/bank': `Bank portal · ${SITE_NAME}`,
  '/bank/login': `Bank sign in · ${SITE_NAME}`,
  '/bank/dashboard': `Bank dashboard · ${SITE_NAME}`,
  '/bank/request': `New verification request · ${SITE_NAME}`,
  '/bank/requests/[id]': `Request details · ${SITE_NAME}`,
}

function PageHead() {
  const router = useRouter()
  const title = PAGE_TITLES[router.pathname] ?? DEFAULT_TITLE

  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={DESCRIPTION} />
      <meta name="theme-color" content="#4f46e5" />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={DESCRIPTION} />
      <meta property="og:type" content="website" />
    </Head>
  )
}

export default function App({ Component, pageProps }: AppProps) {
  return (
    <AuthProvider>
      <PageHead />
      <Component {...pageProps} />
    </AuthProvider>
  )
}
