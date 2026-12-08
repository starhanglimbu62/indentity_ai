import { useRouter } from 'next/router'
import { useCallback, useEffect, useState } from 'react'
import Layout from '../../../src/components/Layout'
import api from '../../../src/api/api'
import { useRequireAuth } from '../../../src/hooks/useRequireAuth'

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Awaiting your consent',
  APPROVED: 'Consent recorded',
  VERIFIED: 'Prototype proof verified',
  DENIED: 'Request denied',
  EXPIRED: 'Request expired',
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
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<any | null>(null)

  const fetchVerify = useCallback(async () => {
    if (!id || !ready) return
    setLoading(true)
    setError(null)
    try {
      const request = await api.getVerificationRequest(String(id)) as any
      setResult({
        verified: request.status === 'VERIFIED',
        status: request.status,
        claim: request.claim,
        timestamp: request.verified_at,
        verification_id: request.id,
      })
    } catch (err: any) {
      setError(err?.data?.error || err?.data?.detail || (typeof err?.data === 'string' ? err.data : 'We could not load the verification result.'))
    } finally {
      setLoading(false)
    }
  }, [id, ready])

  useEffect(() => { fetchVerify() }, [fetchVerify])

  const generateProof = async () => {
    if (!id || generating) return
    setGenerating(true)
    setError(null)
    try {
      await api.generateProof(String(id))
      await fetchVerify()
    } catch (err: any) {
      setError(err?.data?.error || 'Proof generation failed. Please try again.')
    } finally {
      setGenerating(false)
    }
  }

  return (
    <Layout>
      <div className="mx-auto max-w-xl">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">Verification status</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Verification result</h1>

          {loading && (
            <div role="status" className="mt-8 flex items-center gap-3 text-sm text-slate-600">
              <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-200 border-t-indigo-600" />
              Loading verification status...
            </div>
          )}

          {error && <div role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

          {result && (
            <div className="mt-6 space-y-3" aria-live="polite">
              <div className={`rounded-lg border p-4 font-semibold ${result.verified ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
                {STATUS_LABELS[result.status] ?? `Verification status: ${result.status}`}
              </div>

              {result.status === 'APPROVED' && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                  <p className="text-sm text-indigo-900">Your consent is recorded. Proof generation has not completed yet.</p>
                  <button
                    type="button"
                    onClick={generateProof}
                    disabled={generating}
                    className="mt-4 flex min-h-[44px] items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {generating ? 'Generating and verifying...' : 'Generate and verify proof'}
                  </button>
                </div>
              )}

              {result.verified && (
                <p className="text-sm text-amber-800">
                  Prototype limitation: the age proof is not cryptographically bound to the verified credential or its source date of birth. Do not use this result as production identity evidence.
                </p>
              )}

              {result.status !== 'APPROVED' && (
                <button
                  type="button"
                  onClick={fetchVerify}
                  disabled={loading}
                  className="flex min-h-[44px] items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                >
                  {loading ? 'Refreshing...' : 'Refresh status'}
                </button>
              )}

              <dl className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
                <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between"><dt className="text-slate-600">Verified</dt><dd className="font-medium text-slate-900">{result.verified ? 'Yes' : 'No'}</dd></div>
                <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between"><dt className="text-slate-600">Claim</dt><dd className="break-all font-medium text-slate-900 sm:text-right">{result.claim}</dd></div>
                <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between"><dt className="text-slate-600">Timestamp</dt><dd className="break-all font-medium text-slate-900 sm:text-right">{formatTimestamp(result.timestamp)}</dd></div>
                <div className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:justify-between"><dt className="text-slate-600">Verification ID</dt><dd className="break-all font-mono text-xs text-slate-700 sm:text-right">{String(result.verification_id)}</dd></div>
              </dl>
            </div>
          )}
        </div>
      </div>
    </Layout>
  )
}
