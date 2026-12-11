import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState } from 'react'
import { useAuth } from '../hooks/useAuth'

const consumerLinks = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/requests', label: 'Requests' },
  { href: '/credentials', label: 'Credentials' },
  { href: '/dashboard/notifications', label: 'Alerts' },
]

const bankLinks = [
  { href: '/bank/dashboard', label: 'Dashboard' },
  { href: '/bank/request', label: 'New request' },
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

  const isActive = (href: string) =>
    router.pathname === href || router.pathname.startsWith(`${href}/`)

  const logOut = () => {
    setToken(null)
    setMenuOpen(false)
    router.push('/')
  }

  const signOutBank = () => {
    sessionStorage.removeItem('bank')
    sessionStorage.removeItem('bank_api_key')
    setBank(null)
    setMenuOpen(false)
    router.push('/bank/login')
  }

  const links = isBankArea ? (bank ? bankLinks : []) : token ? consumerLinks : []

  return (
    <nav className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            href={isBankArea ? '/bank' : '/'}
            className="flex min-h-[44px] items-center gap-2 rounded-lg text-lg font-bold tracking-tight text-slate-950"
          >
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm text-white">I</span>
            <span className="truncate">IdentityAI</span>
          </Link>

          {links.length > 0 && (
            <div className="hidden items-center gap-1 md:flex">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={isActive(link.href) ? 'page' : undefined}
                  className={`flex min-h-[40px] items-center rounded-lg px-3 text-sm font-medium transition ${isActive(link.href) ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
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
                <button
                  onClick={signOutBank}
                  className="flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                >
                  Sign out
                </button>
              ) : (
                <Link
                  href="/bank/login"
                  className="flex min-h-[40px] items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
                >
                  Bank sign in
                </Link>
              )
            ) : token ? (
              <button
                onClick={logOut}
                className="flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
              >
                Log out
              </button>
            ) : (
              <>
                <Link href="/login" className="flex min-h-[40px] items-center px-2 text-sm font-medium text-slate-600 hover:text-slate-950">Log in</Link>
                <Link href="/register" className="flex min-h-[40px] items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700">Create account</Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 text-slate-700 transition hover:bg-slate-100 md:hidden"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-5 w-5">
              {menuOpen ? (
                <path d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-nav" className="border-t border-slate-200 bg-white md:hidden">
          <div className="mx-auto max-w-6xl space-y-1 px-4 py-3 sm:px-6">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isActive(link.href) ? 'page' : undefined}
                className={`flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium ${isActive(link.href) ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-100'}`}
              >
                {link.label}
              </Link>
            ))}

            <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
              {isBankArea ? (
                bank ? (
                  <button onClick={signOutBank} className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm font-medium text-red-700 hover:bg-red-50">
                    Sign out
                  </button>
                ) : (
                  <Link href="/bank/login" className="flex min-h-[44px] items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white">
                    Bank sign in
                  </Link>
                )
              ) : token ? (
                <button onClick={logOut} className="flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-sm font-medium text-red-700 hover:bg-red-50">
                  Log out
                </button>
              ) : (
                <>
                  <Link href="/login" className="flex min-h-[44px] items-center rounded-lg px-3 text-sm font-medium text-slate-700 hover:bg-slate-100">
                    Log in
                  </Link>
                  <Link href="/register" className="flex min-h-[44px] items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white">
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
