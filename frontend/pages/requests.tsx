import Link from 'next/link'
import Layout from '../src/components/Layout'
import { useCallback, useEffect, useState } from 'react'
import api from '../src/api/api'
import type { VerificationRequestSummary } from '../src/api/api'
import { useRequireAuth } from '../src/hooks/useRequireAuth'

const CLAIM_LABELS: Record<string, string> = {
  AGE_OVER_18: 'Over 18',
}

const STATUS_META: Record<
  string,
  { label: string; pill: string; description: string }
> = {
  PENDING: {
    label: 'Needs your review',
    pill: 'bg-amber-100 text-amber-800',
    description: 'A bank is waiting for your consent.',
  },
  APPROVED: {
    label: 'Consent given',
    pill: 'bg-blue-100 text-blue-800',
    description: 'Your consent is recorded. Finish verification to send the result.',
  },
  VERIFIED: {
    label: 'Verified',
    pill: 'bg-emerald-100 text-emerald-800',
    description: 'The bank received a verified result.',
  },
  DENIED: {
    label: 'Denied',
    pill: 'bg-red-100 text-red-800',
    description: 'You declined this request.',
  },
  EXPIRED: {
    label: 'Expired',
    pill: 'bg-slate-100 text-slate-700',
    description: 'This request expired before it was completed.',
  },
}

const STATUS_ORDER: Record<string, number> = {
  PENDING: 0,
  APPROVED: 1,
  VERIFIED: 2,
  DENIED: 3,
  EXPIRED: 4,
}

function formatDate(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export default function Requests() {
  const ready = useRequireAuth()
  const [requests, setRequests] = useState<VerificationRequestSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadRequests = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.getVerificationRequests()
      const sorted = [...data].sort((first, second) => {
        const statusDelta =
          (STATUS_ORDER[first.status] ?? 9) - (STATUS_ORDER[second.status] ?? 9)
        if (statusDelta !== 0) return statusDelta
        return new Date(second.created_at).getTime() - new Date(first.created_at).getTime()
      })
      setRequests(sorted)
    } catch {
      setError('We could not load your requests. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (ready) void loadRequests()
  }, [ready, loadRequests])

  const pending = requests.filter((request) => request.status === 'PENDING')
  const inProgress = requests.filter((request) => request.status === 'APPROVED')
  const history = requests.filter(
    (request) => request.status !== 'PENDING' && request.status !== 'APPROVED'
  )

  const renderRequest = (request: VerificationRequestSummary) => {
    const meta = STATUS_META[request.status] ?? {
      label: request.status,
      pill: 'bg-slate-100 text-slate-700',
      description: '',
    }
    const claim = CLAIM_LABELS[request.claim] ?? request.claim
    const isPending = request.status === 'PENDING'
    const isApproved = request.status === 'APPROVED'

    return (
      <li
        key={request.id}
        className={`rounded-xl border bg-white p-5 shadow-sm ${
          isPending ? 'border-indigo-200' : 'border-slate-200'
        }`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-slate-900">
                {request.bank?.name || 'A bank'}
              </h2>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${meta.pill}`}
              >
                {meta.label}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Wants to confirm your age is over 18
            </p>
            <p className="mt-1 text-sm text-slate-500">{meta.description}</p>
            <p className="mt-2 text-xs text-slate-500">
              Received {formatDate(request.created_at)}
            </p>
            <details className="mt-2 text-xs text-slate-500">
              <summary className="cursor-pointer font-medium text-slate-600">
                Request details
              </summary>
              <dl className="mt-2 space-y-1">
                <div className="flex gap-2">
                  <dt className="font-medium text-slate-600">Claim:</dt>
                  <dd>{claim}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="font-medium text-slate-600">Request ID:</dt>
                  <dd className="break-all font-mono">{request.id}</dd>
                </div>
              </dl>
            </details>
          </div>

          <div className="flex shrink-0 flex-col gap-2 sm:items-end">
            {isPending && (
              <Link
                href={`/verification/consent/${request.id}`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white transition hover:bg-indigo-700"
              >
                Review and approve
              </Link>
            )}
            {isApproved && (
              <Link
                href={`/verification/result/${request.id}`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white transition hover:bg-indigo-700"
              >
                Finish verification
              </Link>
            )}
            {!isPending && !isApproved && (
              <Link
                href={`/verification/result/${request.id}`}
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                View result
              </Link>
            )}
          </div>
        </div>
      </li>
    )
  }

  return (
    <Layout>
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">
              Verification requests
            </p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">
              Review requests from banks
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Approve a request once and we will handle the rest. You can see
              every result here.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            ← Back to dashboard
          </Link>
        </div>

        {loading && (
          <div
            role="status"
            className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600"
            />
            <p className="mt-3 text-sm text-slate-600">Loading your requests...</p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void loadRequests()}
              className="mt-3 inline-flex min-h-[40px] items-center rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-100"
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && requests.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
            <h2 className="font-bold text-slate-900">No requests yet</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              When a bank asks you to confirm your age, the request will appear
              here. If you have not verified your identity yet, start there
              first.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <Link
                href="/identity/upload"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-indigo-600 px-4 font-semibold text-white transition hover:bg-indigo-700"
              >
                Verify my identity
              </Link>
              <Link
                href="/dashboard"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 px-4 font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Back to dashboard
              </Link>
            </div>
          </div>
        )}

        {!loading && !error && pending.length > 0 && (
          <section aria-labelledby="needs-attention">
            <div className="flex items-center gap-2">
              <h2 id="needs-attention" className="text-lg font-bold text-slate-900">
                Needs your attention
              </h2>
              <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                {pending.length}
              </span>
            </div>
            <ul className="mt-4 space-y-3">{pending.map(renderRequest)}</ul>
          </section>
        )}

        {!loading && !error && inProgress.length > 0 && (
          <section aria-labelledby="in-progress">
            <h2 id="in-progress" className="text-lg font-bold text-slate-900">
              Finish these
            </h2>
            <ul className="mt-4 space-y-3">{inProgress.map(renderRequest)}</ul>
          </section>
        )}

        {!loading && !error && history.length > 0 && (
          <section aria-labelledby="request-history">
            <h2 id="request-history" className="text-lg font-bold text-slate-900">
              History
            </h2>
            <ul className="mt-4 space-y-3">{history.map(renderRequest)}</ul>
          </section>
        )}
      </div>
    </Layout>
  )
}
