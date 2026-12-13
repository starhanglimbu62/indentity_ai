import Link from 'next/link'
import Layout from '../../src/components/Layout'
import { useEffect, useState } from 'react'
import api from '../../src/api/api'
import type {
  CredentialSummary,
  VerificationRequestSummary,
} from '../../src/api/api'
import { useRequireAuth } from '../../src/hooks/useRequireAuth'

const CLAIM_LABELS: Record<string, string> = {
  AGE_OVER_18: 'Over 18',
}

function formatDate(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export default function Dashboard() {
  const ready = useRequireAuth()
  const [notifications, setNotifications] = useState<any[]>([])
  const [requests, setRequests] = useState<VerificationRequestSummary[]>([])
  const [credentials, setCredentials] = useState<CredentialSummary[]>([])
  const [accountReference, setAccountReference] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return

    let active = true

    const load = async () => {
      const [notificationsResult, requestsResult, credentialsResult, profileResult] =
        await Promise.allSettled([
          api.getNotifications(),
          api.getVerificationRequests(),
          api.getCredentials(),
          api.getAccountProfile(),
        ])

      if (!active) return

      if (notificationsResult.status === 'fulfilled') {
        setNotifications(notificationsResult.value as any[])
      }
      if (requestsResult.status === 'fulfilled') {
        setRequests(requestsResult.value)
      } else {
        setError('We could not load your requests. Please refresh to try again.')
      }
      if (credentialsResult.status === 'fulfilled') {
        setCredentials(credentialsResult.value)
      }
      if (profileResult.status === 'fulfilled') {
        setAccountReference(profileResult.value.account_reference)
      }
      setLoading(false)
    }

    void load()

    return () => {
      active = false
    }
  }, [ready])

  const pendingNotifications = notifications.filter((item) => !item.is_read).length
  const pendingRequests = requests
    .filter((request) => request.status === 'PENDING')
    .sort(
      (first, second) =>
        new Date(second.created_at).getTime() -
        new Date(first.created_at).getTime()
    )
  const hasCredential = credentials.some(
    (credential) =>
      credential.status === 'ACTIVE' &&
      credential.is_active &&
      (!credential.expires_at ||
        new Date(credential.expires_at).getTime() > Date.now())
  )

  const quickActions = hasCredential
    ? [
        {
          title: 'Review requests',
          detail:
            pendingRequests.length > 0
              ? `${pendingRequests.length} waiting for you`
              : 'Nothing waiting right now',
          href: '/requests',
          accent:
            pendingRequests.length > 0
              ? 'bg-indigo-50 text-indigo-700'
              : 'bg-slate-100 text-slate-700',
        },
        {
          title: 'My credentials',
          detail: 'View your verified identity',
          href: '/credentials',
          accent: 'bg-emerald-50 text-emerald-700',
        },
        {
          title: 'Alerts',
          detail:
            pendingNotifications > 0
              ? `${pendingNotifications} new`
              : 'No new alerts',
          href: '/dashboard/notifications',
          accent:
            pendingNotifications > 0
              ? 'bg-red-50 text-red-700'
              : 'bg-amber-50 text-amber-700',
        },
        {
          title: 'Upload document',
          detail: 'Add or refresh a document',
          href: '/identity/upload',
          accent: 'bg-slate-100 text-slate-700',
        },
      ]
    : [
        {
          title: 'Verify your identity',
          detail: 'Upload a document to get started',
          href: '/identity/upload',
          accent: 'bg-indigo-50 text-indigo-700',
        },
        {
          title: 'Review requests',
          detail: 'See bank requests',
          href: '/requests',
          accent: 'bg-slate-100 text-slate-700',
        },
        {
          title: 'Alerts',
          detail:
            pendingNotifications > 0
              ? `${pendingNotifications} new`
              : 'No new alerts',
          href: '/dashboard/notifications',
          accent:
            pendingNotifications > 0
              ? 'bg-red-50 text-red-700'
              : 'bg-amber-50 text-amber-700',
        },
        {
          title: 'My credentials',
          detail: 'No credentials yet',
          href: '/credentials',
          accent: 'bg-slate-100 text-slate-700',
        },
      ]

  return (
    <Layout>
      <div className="space-y-8">
        <section className="overflow-hidden rounded-xl bg-slate-950 px-6 py-8 text-white shadow-sm sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold uppercase tracking-widest text-indigo-300">
              Identity workspace
            </p>
            {!loading && (
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                  hasCredential
                    ? 'bg-emerald-400/15 text-emerald-200'
                    : 'bg-amber-400/15 text-amber-200'
                }`}
              >
                {hasCredential ? 'Identity verified' : 'Not verified yet'}
              </span>
            )}
          </div>
          <h1 className="mt-3 max-w-xl text-3xl font-bold tracking-tight sm:text-4xl">
            Your verified identity, in your hands.
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-6 text-slate-300">
            Manage your credentials and approve privacy-preserving verification
            requests from one secure place.
          </p>
          {!loading && !hasCredential && (
            <Link
              href="/identity/upload"
              className="mt-6 inline-flex min-h-[44px] items-center rounded-lg bg-white px-5 text-sm font-semibold text-slate-950 transition hover:bg-indigo-50"
            >
              Verify my identity
            </Link>
          )}
        </section>

        {!loading && accountReference && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-bold text-slate-900">Your account reference</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                  Share this reference with a bank so it can request your verification. It does not reveal your name, email, or identity data.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(accountReference)
                    setCopied(true)
                  } catch {
                    setCopied(false)
                  }
                }}
                className="inline-flex min-h-[44px] items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              >
                {copied ? 'Copied' : 'Copy reference'}
              </button>
            </div>
            <p className="mt-4 break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-sm text-slate-800">
              {accountReference}
            </p>
          </section>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {!loading && !hasCredential && (
          <section className="rounded-xl border border-indigo-200 bg-indigo-50 p-5 sm:p-6">
            <h2 className="font-bold text-indigo-950">
              Start with one document
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-indigo-900">
              Upload a citizenship document once. We will verify it and create a
              reusable credential, so future requests only need your approval.
            </p>
            <Link
              href="/identity/upload"
              className="mt-4 inline-flex min-h-[44px] items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              Upload a document
            </Link>
          </section>
        )}

        <section>
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Quick actions</h2>
              <p className="mt-1 text-sm text-slate-500">
                Everything you need, in a few clicks.
              </p>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {quickActions.map((action) => (
              <Link
                key={action.href}
                href={action.href}
                className="group rounded-xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
              >
                <span
                  className={`flex h-10 w-10 items-center justify-center rounded-lg text-lg font-bold ${action.accent}`}
                >
                  +
                </span>
                <span className="mt-5 block font-semibold text-slate-900">
                  {action.title}
                </span>
                <span className="mt-1 block text-sm text-slate-500">
                  {action.detail}
                </span>
                <span className="mt-5 block text-sm font-semibold text-indigo-600 transition group-hover:text-indigo-700">
                  Open <span aria-hidden="true">→</span>
                </span>
              </Link>
            ))}
          </div>
        </section>

        {!loading && pendingRequests.length > 0 && (
          <section>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Waiting for you
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Banks requesting your verification
                </p>
              </div>
              <Link
                href="/requests"
                className="inline-flex min-h-[40px] items-center text-sm font-semibold text-indigo-600 hover:text-indigo-700"
              >
                View all requests →
              </Link>
            </div>
            <div className="mt-5 space-y-3">
              {pendingRequests.slice(0, 3).map((request) => (
                <div
                  key={request.id}
                  className="rounded-lg border border-slate-200 bg-white p-4 transition hover:border-indigo-200"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {request.bank?.name || 'A bank'}
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        Wants to confirm your age is over 18
                      </p>
                      <p className="mt-2 text-xs text-slate-500">
                        {formatDate(request.created_at)}
                      </p>
                    </div>
                    <Link
                      href={`/verification/consent/${request.id}`}
                      className="flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 sm:justify-start"
                    >
                      Review and approve
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {!loading && hasCredential && pendingRequests.length === 0 && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm sm:p-6">
            No bank requests are waiting for you right now. We will let you know
            when one arrives.
          </section>
        )}
      </div>
    </Layout>
  )
}
