import { useRouter } from 'next/router'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import Layout from '../../../src/components/Layout'
import api from '../../../src/api/api'
import { useRequireAuth } from '../../../src/hooks/useRequireAuth'

const CLAIM_DESCRIPTIONS: Record<string, string> = {
  AGE_OVER_18: 'The bank wants to confirm that you are over 18 years old.',
}

export default function ConsentPage() {
  const router = useRouter()
  const ready = useRequireAuth()
  const { id } = router.query
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [decision, setDecision] = useState<boolean | null>(null)
  const [request, setRequest] = useState<any>(null)
  const [fetching, setFetching] = useState(true)

  useEffect(() => {
    const fetchRequest = async () => {
      if (!id) return
      try {
        const data = await api.getVerificationRequest(String(id))
        setRequest(data)
      } catch {
        setError(
          'We could not load this request. It may have expired or already been reviewed.'
        )
      } finally {
        setFetching(false)
      }
    }

    if (id && ready) {
      void fetchRequest()
    }
  }, [id, ready])

  const submit = async (approved: boolean) => {
    if (!id) return
    setLoading(true)
    setError(null)
    try {
      await api.consentRequest(String(id), approved)
      setSuccess(true)
      setDecision(approved)
      window.setTimeout(() => {
        router.push(
          approved ? `/verification/result/${id}` : '/requests'
        )
      }, 650)
    } catch (err: any) {
      setError(
        err?.data?.error ||
          err?.data?.detail ||
          (approved
            ? 'We could not record your consent. Please try again.'
            : 'We could not record your decision. Please try again.')
      )
    } finally {
      setLoading(false)
    }
  }

  if (fetching) {
    return (
      <Layout>
        <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center justify-center gap-2" role="status">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
            <p className="text-slate-600">Loading request...</p>
          </div>
        </div>
      </Layout>
    )
  }

  const claim = request?.claim ?? 'AGE_OVER_18'
  const claimDescription =
    CLAIM_DESCRIPTIONS[claim] ?? `The bank wants to verify: ${claim}`
  const isPending = request?.status === 'PENDING'
  const isApproved = request?.status === 'APPROVED'
  const isVerified = request?.status === 'VERIFIED'

  return (
    <Layout>
      <div className="mx-auto max-w-2xl">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">
            Your approval
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            Review this request
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-500">
            Approve once. We will generate the proof and send the result to the
            bank automatically.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {request && (
            <div className="mt-8 space-y-5">
              <div className="rounded-lg bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Requesting bank
                </p>
                <p className="mt-2 text-lg font-semibold text-slate-900">
                  {request.bank?.name}
                </p>
              </div>

              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  What they asked for
                </p>
                <p className="mt-2 text-lg font-semibold text-indigo-900">
                  Over 18
                </p>
                <p className="mt-2 text-sm text-indigo-700">{claimDescription}</p>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                  <span aria-hidden="true" className="text-lg">
                    ✓
                  </span>
                  Only the result is shared
                </p>
                <p className="mt-2 text-sm leading-6 text-emerald-800">
                  The bank receives a verified yes/no result, the claim, a
                  timestamp, and a verification ID. It never sees your date of
                  birth, ID number, document, address, or raw credential data.
                </p>
                <p className="mt-2 text-sm leading-6 text-emerald-800">
                  Your proof is cryptographically bound to your verified
                  credential and source document, so it cannot be reused by
                  someone else.
                </p>
              </div>

              {success ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 font-semibold text-emerald-800"
                >
                  <span aria-hidden="true">✓</span>{' '}
                  {decision
                    ? 'Approved. Generating your verification result...'
                    : 'Decision recorded. Returning to your requests...'}
                </div>
              ) : isVerified ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  This request is already verified.{' '}
                  <Link
                    href={`/verification/result/${request.id}`}
                    className="font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    View the result
                  </Link>
                  .
                </div>
              ) : isApproved ? (
                <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                  <p className="font-semibold">You already approved this request.</p>
                  <p className="mt-1">
                    Finish verification to generate the proof and send the result
                    to the bank.
                  </p>
                  <Link
                    href={`/verification/result/${request.id}`}
                    className="mt-3 inline-flex min-h-[44px] items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700"
                  >
                    Finish verification
                  </Link>
                </div>
              ) : !isPending ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                  This request no longer needs your response
                  {request.status ? ` (status: ${request.status})` : ''}.{' '}
                  <Link
                    href="/requests"
                    className="font-semibold text-indigo-600 hover:text-indigo-700"
                  >
                    Back to requests
                  </Link>
                  .
                </div>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => submit(true)}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loading && (
                      <span
                        aria-hidden="true"
                        className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                      />
                    )}
                    {loading ? 'Recording your decision...' : 'Approve and verify'}
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => submit(false)}
                    className="flex min-h-[48px] flex-1 items-center justify-center rounded-lg border border-slate-300 px-4 font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Deny
                  </button>
                </div>
              )}

              <Link
                href="/requests"
                className="inline-flex min-h-[40px] items-center text-sm font-semibold text-slate-600 hover:text-slate-900"
              >
                ← Back to requests
              </Link>
            </div>
          )}
        </div>
      </div>
    </Layout>
  )
}
