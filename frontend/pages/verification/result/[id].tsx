import Link from 'next/link'
import { useRouter } from 'next/router'
import { useCallback, useEffect, useRef, useState } from 'react'
import Layout from '../../../src/components/Layout'
import api from '../../../src/api/api'
import { useRequireAuth } from '../../../src/hooks/useRequireAuth'

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Waiting for your consent',
  APPROVED: 'Creating your proof',
  VERIFIED: 'Verified',
  DENIED: 'Request denied',
  EXPIRED: 'Request expired',
}

const CLAIM_LABELS: Record<string, string> = {
  AGE_OVER_18: 'Over 18',
}

function formatTimestamp(value: string | null | undefined) {
  if (!value) return 'Not yet verified'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export default function ResultPage() {
  const router = useRouter()
  const ready = useRequireAuth()
  const { id } = router.query
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<any | null>(null)
  const [proofFailed, setProofFailed] = useState(false)
  const autoProveStarted = useRef<string | null>(null)
  const generatingRef = useRef(false)

  const fetchVerify = useCallback(
    async (showSpinner = true) => {
      if (!id || !ready) return
      if (showSpinner) setLoading(true)
      setError(null)
      try {
        const request = (await api.getVerificationRequest(String(id))) as any
        setResult({
          verified: request.status === 'VERIFIED',
          status: request.status,
          claim: request.claim,
          timestamp: request.verified_at,
          verification_id: request.id,
        })
      } catch (err: any) {
        setError(
          err?.data?.error ||
            err?.data?.detail ||
            (typeof err?.data === 'string'
              ? err.data
              : 'We could not load the verification result.')
        )
      } finally {
        setLoading(false)
      }
    },
    [id, ready]
  )

  useEffect(() => {
    void fetchVerify()
  }, [fetchVerify])

  const runProof = useCallback(async () => {
    if (!id || generatingRef.current) return
    generatingRef.current = true
    setGenerating(true)
    setProofFailed(false)
    setError(null)
    try {
      await api.generateProof(String(id))
      await fetchVerify(false)
    } catch (err: any) {
      setProofFailed(true)
      setError(
        err?.data?.error ||
          'We could not finish the verification. Please try again.'
      )
    } finally {
      generatingRef.current = false
      setGenerating(false)
    }
  }, [id, fetchVerify])

  useEffect(() => {
    if (!ready || !id || !result) return
    if (result.status !== 'APPROVED') return

    const key = String(id)
    if (autoProveStarted.current === key) return

    autoProveStarted.current = key
    void runProof()
  }, [ready, id, result, runProof])

  const claim = CLAIM_LABELS[result?.claim] ?? result?.claim ?? 'Verification'
  const status = result?.status

  return (
    <Layout>
      <div className="mx-auto max-w-xl">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">
            Verification status
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            {status && STATUS_LABELS[status] ? STATUS_LABELS[status] : 'Verification result'}
          </h1>

          {loading && !result && (
            <div
              role="status"
              className="mt-8 flex items-center gap-3 text-sm text-slate-600"
            >
              <span
                aria-hidden="true"
                className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600"
              />
              Loading verification status...
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {result && (
            <div className="mt-6 space-y-4" aria-live="polite">
              {status === 'APPROVED' && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                  {generating || !proofFailed ? (
                    <div role="status" className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-0.5 h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600"
                      />
                      <div>
                        <p className="font-semibold text-indigo-950">
                          Creating your privacy-preserving proof...
                        </p>
                        <p className="mt-1 text-sm leading-6 text-indigo-800">
                          This usually takes a few seconds. Please keep this page
                          open. We will send the result to the bank
                          automatically.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <p className="font-semibold text-indigo-950">
                        Your proof has not been generated yet.
                      </p>
                      <p className="mt-1 text-sm leading-6 text-indigo-800">
                        Try again. If it keeps failing, ask the bank to send a new
                        request.
                      </p>
                      <button
                        type="button"
                        onClick={() => void runProof()}
                        className="mt-3 inline-flex min-h-[44px] items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700"
                      >
                        Generate proof
                      </button>
                    </div>
                  )}
                </div>
              )}

              {status === 'VERIFIED' && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5">
                  <p className="flex items-center gap-2 text-lg font-bold text-emerald-900">
                    <span aria-hidden="true">✓</span>
                    Verified
                  </p>
                  <p className="mt-2 text-sm leading-6 text-emerald-800">
                    The bank received the result for {claim.toLowerCase()}. Your
                    date of birth, ID number, and document details were not
                    shared.
                  </p>
                  <p className="mt-2 text-sm leading-6 text-emerald-800">
                    This proof is cryptographically bound to your verified
                    credential and cannot be reused for a different date of
                    birth.
                  </p>
                </div>
              )}

              {status === 'PENDING' && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
                  <p className="font-semibold text-amber-950">
                    Waiting for your consent
                  </p>
                  <p className="mt-1 text-sm leading-6 text-amber-800">
                    Review the request and approve it to continue.
                  </p>
                  <Link
                    href={`/verification/consent/${id}`}
                    className="mt-3 inline-flex min-h-[44px] items-center rounded-lg bg-amber-600 px-4 text-sm font-semibold text-white transition hover:bg-amber-700"
                  >
                    Review request
                  </Link>
                </div>
              )}

              {status === 'DENIED' && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4">
                  <p className="font-semibold text-red-950">Request denied</p>
                  <p className="mt-1 text-sm leading-6 text-red-800">
                    You declined this request. The bank was not sent a result.
                  </p>
                </div>
              )}

              {status === 'EXPIRED' && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                  <p className="font-semibold text-slate-900">Request expired</p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">
                    This request expired before it was completed. Ask the bank to
                    send a new one.
                  </p>
                </div>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <Link
                  href="/requests"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700"
                >
                  Back to requests
                </Link>
                <Link
                  href="/dashboard"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Dashboard
                </Link>
              </div>

              <details className="text-xs text-slate-500">
                <summary className="cursor-pointer font-medium text-slate-600">
                  Verification details
                </summary>
                <dl className="mt-2 space-y-1">
                  <div className="flex gap-2">
                    <dt className="font-medium text-slate-600">Claim:</dt>
                    <dd>{claim}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="font-medium text-slate-600">Verified:</dt>
                    <dd>{formatTimestamp(result.timestamp)}</dd>
                  </div>
                  <div className="flex gap-2">
                    <dt className="font-medium text-slate-600">
                      Verification ID:
                    </dt>
                    <dd className="break-all font-mono">
                      {String(result.verification_id)}
                    </dd>
                  </div>
                </dl>
              </details>
            </div>
          )}
        </div>
      </div>
    </Layout>
  )
}
