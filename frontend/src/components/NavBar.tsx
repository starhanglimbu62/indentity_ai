import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { Button, ButtonLink } from './ui/Button'
import { cx } from '../lib/cx'

const consumerLinks = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/requests', label: 'Requests' },
  { href: '/credentials', label: 'Credentials' },
  { href: '/dashboard/notifications', label: 'Alerts' },
]

const bankLinks = [
  { href: '/bank/dashboard', label: 'Bank dashboard' },
  { href: '/bank/request', label: 'New request' },
]

const publicLinks = [
  { href: '/', label: 'Home' },
  { href: '/bank', label: 'For banks' },
]

export default function NavBar() {
  const { token, setToken } = useAuth()
  const router = useRouter()
  const [menuOpen, setMenuOpen] = useState(false)
  const [bank, setBank] = useState<any>(null)

  const isBankArea = router.pathname.startsWith('/bank')

  useEffect(() => {
    setMenuOpen(false)
  }, [router.pathname])

  useEffect(() => {
    try {
      setBank(JSON.parse(sessionStorage.getItem('bank') || 'null'))
    } catch {
      setBank(null)
    }
  }, [router.pathname])

  const isActive = (href: string) => {
    if (href === '/') return router.pathname === '/'
    return router.pathname === href || router.pathname.startsWith(`${href}/`)
  }

  const logOut = () => {
    setToken(null)
    setMenuOpen(false)
    router.push('/')
  }

  const signOutBank = () => {
    sessionStorage.removeItem('bank')
    sessionStorage.removeItem('bank_access')
    sessionStorage.removeItem('bank_refresh')
    sessionStorage.removeItem('bank_api_key')
    setBank(null)
    setMenuOpen(false)
    router.push('/bank/login')
  }

  const links = isBankArea ? (bank ? bankLinks : []) : token ? consumerLinks : publicLinks

  const linkClass = (href: string) =>
    cx(
      'flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium transition',
      isActive(href)
        ? 'bg-secondary/10 text-secondary font-semibold'
        : 'text-muted-foreground hover:bg-muted hover:text-primary'
    )

  return (
    <nav className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            href={isBankArea ? '/bank' : '/'}
            className="flex min-h-[44px] items-center gap-2 rounded-lg text-lg font-semibold tracking-tight text-primary"
          >
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-white">
              I
            </span>
            <span className="truncate">IdentityAI</span>
          </Link>

          {links.length > 0 && (
            <div className="hidden items-center gap-1 md:flex">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive(link.href) ? 'page' : undefined}
                  className={linkClass(link.href)}
                >
                  {link.label}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden items-center gap-2 md:flex">
            {isBankArea ? (
              bank ? (
                <Button variant="secondary" size="sm" onClick={signOutBank}>
                  Sign out
                </Button>
              ) : (
                <ButtonLink href="/bank/login" variant="primary" size="sm">
                  Bank sign in
                </ButtonLink>
              )
            ) : token ? (
              <Button variant="secondary" size="sm" onClick={logOut}>
                Log out
              </Button>
            ) : (
              <>
                <Link href="/login" className="flex min-h-[44px] items-center px-2 text-sm font-medium text-muted-foreground hover:text-primary">
                  Log in
                </Link>
                <ButtonLink href="/register" variant="primary" size="sm">
                  Create account
                </ButtonLink>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-line text-primary transition hover:bg-muted md:hidden"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-nav" className="border-t border-line bg-surface md:hidden">
          <div className="mx-auto max-w-6xl space-y-1 px-4 py-3 sm:px-6">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive(link.href) ? 'page' : undefined}
                className={linkClass(link.href)}
              >
                {link.label}
              </Link>
            ))}

            <div className="mt-2 space-y-1 border-t border-line pt-2">
              {isBankArea ? (
                bank ? (
                  <button onClick={signOutBank} className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm font-medium text-danger hover:bg-danger/5">
                    Sign out
                  </button>
                ) : (
                  <Link href="/bank/login" className="flex min-h-[44px] items-center rounded-lg bg-accent px-3 text-sm font-semibold text-white">
                    Bank sign in
                  </Link>
                )
              ) : token ? (
                <button onClick={logOut} className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm font-medium text-danger hover:bg-danger/5">
                  Log out
                </button>
              ) : (
                <>
                  <Link href="/login" className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-primary hover:bg-muted">
                    Log in
                  </Link>
                  <Link href="/register" className="flex min-h-[44px] items-center rounded-lg bg-accent px-3 text-sm font-semibold text-white">
                    Create account
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </nav>
  )
}
