import Layout from '../../../src/components/Layout'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import api from '../../../src/api/api'
import type { BankRequestDetail, BankRequestStatus } from '../../../src/api/api'
import {
  BANK_REQUEST_POLL_INTERVAL_MS,
  shouldPollBankRequest,
} from '../../../src/lib/bankRequestPolling.mjs'

function statusStyles(status: BankRequestStatus | undefined) {
  switch (status) {
    case 'VERIFIED':
      return { panel: 'bg-emerald-50 border-emerald-200', label: 'text-emerald-800', pill: 'bg-emerald-100 text-emerald-800' }
    case 'PENDING':
      return { panel: 'bg-amber-50 border-amber-200', label: 'text-amber-800', pill: 'bg-amber-100 text-amber-800' }
    case 'APPROVED':
      return { panel: 'bg-blue-50 border-blue-200', label: 'text-blue-800', pill: 'bg-blue-100 text-blue-800' }
    case 'DENIED':
      return { panel: 'bg-red-50 border-red-200', label: 'text-red-800', pill: 'bg-red-100 text-red-800' }
    default:
      return { panel: 'bg-slate-50 border-slate-200', label: 'text-slate-600', pill: 'bg-slate-100 text-slate-800' }
  }
}

export default function BankRequestDetailPage() {
  const router = useRouter()
  const { id } = router.query
  const [request, setRequest] = useState<BankRequestDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const bankData = sessionStorage.getItem('bank')
      const bankAccessToken = sessionStorage.getItem('bank_access')
      if (!bankData || !bankAccessToken) router.push('/bank/login')
    }
  }, [router])

  const fetchRequest = useCallback(async (isRefresh = false) => {
    if (!id) return
    if (isRefresh) setRefreshing(true)
    setError(null)
    try {
      const data = await api.getBankRequestDetail(String(id))
      setRequest(data)
    } catch (err: any) {
      setError(err?.data?.detail || err?.data?.error || 'We could not load this request. Please try again.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [id])

  useEffect(() => {
    if (
      id &&
      typeof window !== 'undefined' &&
      sessionStorage.getItem('bank') &&
      sessionStorage.getItem('bank_access')
    ) {
      setLoading(true)
      void fetchRequest()
    }
  }, [id, fetchRequest])

  useEffect(() => {
    if (!request || !shouldPollBankRequest(request.status)) return

    const timer = setInterval(() => {
      void fetchRequest()
    }, BANK_REQUEST_POLL_INTERVAL_MS)

    return () => clearInterval(timer)
  }, [fetchRequest, request?.status])

  const styles = statusStyles(request?.status)

  return (
    <Layout>
      <div className="mx-auto max-w-2xl space-y-6">
        <button
          onClick={() => router.push('/bank/dashboard')}
          className="inline-flex min-h-[44px] items-center text-sm font-semibold text-indigo-600 hover:text-indigo-700"
        >
          ← Back to dashboard
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">Verification request</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Request details</h1>

          {loading && !request && (
            <div role="status" className="mt-8 flex items-center gap-3 text-sm text-slate-600">
              <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
              Loading request...
            </div>
          )}

          {error && (
            <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              {error}
            </div>
          )}

          {request && (
            <>
              <button
                onClick={() => fetchRequest(true)}
                disabled={refreshing}
                className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
              >
                {refreshing && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />}
                {refreshing ? 'Refreshing...' : 'Refresh status'}
              </button>

              <div className="mt-6 space-y-4">
                <div className="rounded-lg bg-slate-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">Verification ID</p>
                  <p className="mt-2 break-all font-mono text-sm text-slate-700">{request.id}</p>
                </div>

                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">Claim</p>
                  <p className="mt-2 font-semibold text-indigo-900">{request.claim}</p>
                </div>

                <div className={`rounded-lg border p-4 ${styles.panel}`}>
                  <p className={`text-xs font-semibold uppercase tracking-wider ${styles.label}`}>Status</p>
                  <div className="mt-2 flex items-center gap-3">
                    <div className={`inline-flex rounded-full px-3 py-1 text-sm font-semibold ${styles.pill}`}>
                      {request.status}
                    </div>
                  </div>
                </div>

                {request.status === 'VERIFIED' && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                    <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                      <span aria-hidden="true" className="text-lg">✓</span>
                      Verification successful
                    </p>
                    <div className="mt-3 space-y-2 text-sm text-emerald-800">
                      <div className="flex justify-between gap-4">
                        <span>Verified at:</span>
                        <span className="font-mono text-xs">
                          {request.verified_at ? new Date(request.verified_at).toLocaleString() : 'N/A'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4">
                        <span>Verification ID:</span>
                        <span className="break-all font-mono text-xs text-right">{request.id}</span>
                      </div>
                    </div>
                    <p className="mt-3 text-xs text-emerald-800">
                      The proof was cryptographically verified and bound to the
                      customer&apos;s verified credential, so it cannot be reused
                      with a different date of birth.
                    </p>
                  </div>
                )}

                {request.status === 'DENIED' && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                    <p className="flex items-center gap-2 text-sm font-semibold text-red-900">
                      <span aria-hidden="true" className="text-lg">✕</span>
                      Request denied
                    </p>
                    <p className="mt-2 text-sm text-red-800">
                      The user declined to verify the requested claim.
                    </p>
                  </div>
                )}

                {request.status === 'PENDING' && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                    <p className="text-sm font-semibold text-amber-900">
                      Awaiting user response
                    </p>
                    <p className="mt-2 text-sm text-amber-800">
                      The verification request has been sent to the user. We&apos;ll update this page as soon as they respond.
                    </p>
                  </div>
                )}

                {request.status === 'APPROVED' && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50 p-4">
                    <p className="text-sm font-semibold text-blue-900">
                      Consent recorded — proof not verified
                    </p>
                    <p className="mt-2 text-sm text-blue-800">
                      The user approved this request, but no proof has been verified yet. Refresh this request to check for a result.
                    </p>
                  </div>
                )}

                <div className="mt-6 space-y-2 rounded-lg bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-slate-900">Request details</p>
                  <div className="flex justify-between gap-4 text-xs text-slate-600">
                    <span>Created:</span>
                    <span>{request.created_at ? new Date(request.created_at).toLocaleString() : 'Unknown'}</span>
                  </div>
                </div>
              </div>

              <button
                onClick={() => router.push('/bank/dashboard')}
                className="mt-6 flex min-h-[44px] w-full items-center justify-center rounded-lg border border-slate-300 px-4 font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Back to dashboard
              </button>
            </>
          )}
        </div>
      </div>
    </Layout>
  )
}
