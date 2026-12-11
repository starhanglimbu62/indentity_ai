import { useEffect, useState } from 'react'
import { useRouter } from 'next/router'

/**
 * Redirects to the login page when the visitor has no access token.
 * Returns true only after the client-side check has run, so callers can
 * avoid firing authenticated requests before the guard is ready.
 */
export function useRequireAuth(): boolean {
  const router = useRouter()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (!sessionStorage.getItem('access')) {
      const next = router.asPath
      router.replace(`/login?next=${encodeURIComponent(next)}`)
      return
    }
    setReady(true)
  }, [router])

  return ready
}

export default useRequireAuth
