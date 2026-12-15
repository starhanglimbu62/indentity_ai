import Link from 'next/link'

const links = [
  { href: '/', label: 'Home' },
  { href: '/bank', label: 'Bank portal' },
  { href: '/register', label: 'Create account' },
]

export default function Footer() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm">
            <div className="flex items-center gap-2 text-primary">
              <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-white">
                I
              </span>
              <span className="text-base font-semibold tracking-tight">IdentityAI</span>
            </div>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Privacy-first identity verification. You approve every request.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Product</p>
            <ul className="mt-3 space-y-2">
              {links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-sm text-muted-foreground transition hover:text-secondary">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="mt-8 flex flex-col gap-2 border-t border-line pt-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>Demo build — identity providers are mocked.</p>
          <p>© {new Date().getFullYear()} IdentityAI</p>
        </div>
      </div>
    </footer>
  )
}
