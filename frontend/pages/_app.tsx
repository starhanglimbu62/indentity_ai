import type { AppProps } from 'next/app'
import '../styles/globals.css'
import { AuthProvider } from '../src/hooks/useAuth'
import Seo from '../src/components/Seo'

export default function App({ Component, pageProps }: AppProps) {
  return (
    <AuthProvider>
      <Seo />
      <Component {...pageProps} />
    </AuthProvider>
  )
}
