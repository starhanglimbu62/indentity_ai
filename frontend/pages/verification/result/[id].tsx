import Link from 'next/link'
import { useRouter } from 'next/router'
import { useCallback, useEffect, useRef, useState } from 'react'
import Layout from '../../../src/components/Layout'
import api from '../../../src/api/api'
import { useRequireAuth } from '../../../src/hooks/useRequireAuth'
import { Alert } from '../../../src/components/ui/Alert'
import { Button } from '../../../src/components/ui/Button'
import { ButtonLink } from '../../../src/components/ui/Button'
import { Card } from '../../../src/components/ui/Card'
import { CopyButton } from '../../../src/components/ui/CopyButton'
import { PageHeader } from '../../../src/components/ui/PageHeader'
import { Spinner } from '../../../src/components/ui/Spinner'
import { StatusBadge } from '../../../src/components/ui/StatusBadge'
import { claimLabel, requestStatusLabel, requestStatusTone } from '../../../src/lib/labels.mjs'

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

  const fetchVerify = useCallback(async (showSpinner = true) => {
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
      setError(err?.data?.error || err?.data?.detail || (typeof err?.data === 'string' ? err.data : 'We could not load the verification result.'))
    } finally {
      setLoading(false)
    }
  }, [id, ready])

  useEffect(() => { void fetchVerify() }, [fetchVerify])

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
      setError(err?.data?.error || 'We could not finish the verification. Please try again.')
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

  const status = result?.status

  return (
    <Layout>
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader
          eyebrow="Verification status"
          title="Verification result"
          description="Track the status of this request. Only the verified result is shared with the bank."
          actions={status ? <StatusBadge tone={requestStatusTone(status)}>{requestStatusLabel(status, 'consumer')}</StatusBadge> : undefined}
        />

        <Card className="p-6 sm:p-8">
          {loading && !result && (
            <div role="status" aria-live="polite" className="flex items-center gap-3 text-sm text-muted-foreground">
              <Spinner />
              <span>Loading verification status...</span>
            </div>
          )}

          {error && <Alert tone="danger" className="mb-5">{error}</Alert>}

          {result && (
            <div className="space-y-5" aria-live="polite">
              {status === 'APPROVED' && (
                <Alert tone="info" title={generating || !proofFailed ? 'Creating your proof...' : 'Proof not generated yet'}>
                  {generating || !proofFailed ? (
                    <div className="flex items-start gap-3">
                      <Spinner className="mt-0.5 h-4 w-4" />
                      <p>This usually takes a few seconds. Keep this page open. We’ll send the result to the bank automatically.</p>
                    </div>
                  ) : (
                    <div>
                      <p>Try again. If it keeps failing, ask the bank to send a new request.</p>
                      <div className="mt-3">
                        <Button variant="primary" size="sm" onClick={() => void runProof()}>Generate proof</Button>
                      </div>
                    </div>
                  )}
                </Alert>
              )}

              {status === 'VERIFIED' && (
                <Alert tone="success" title="Verified">
                  <p>The bank received the result for <span className="font-medium">{claimLabel(result.claim)}</span>. Your date of birth, ID number, and document details were not shared.</p>
                </Alert>
              )}

              {status === 'PENDING' && (
                <Alert tone="warning" title="Waiting for your consent">
                  <p>Review the request and approve it to continue.</p>
                  <div className="mt-3">
                    <ButtonLink href={`/verification/consent/${id}`} variant="primary" size="sm">Review request</ButtonLink>
                  </div>
                </Alert>
              )}

              {status === 'DENIED' && (
                <Alert tone="danger" title="Request denied">
                  You declined this request. The bank was not sent a result.
                </Alert>
              )}

              {status === 'EXPIRED' && (
                <Alert tone="warning" title="Request expired">
                  This request expired before it was completed. Ask the bank to send a new one.
                </Alert>
              )}

              <div className="rounded-lg border border-line bg-canvas p-4">
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Claim</dt>
                    <dd className="mt-1 font-medium text-primary">{claimLabel(result.claim)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Verified</dt>
                    <dd className="mt-1 font-medium text-primary">{formatTimestamp(result.timestamp)}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Verification ID</dt>
                    <dd className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="break-all font-mono text-xs text-primary">{String(result.verification_id)}</span>
                      {result.verification_id && <CopyButton value={String(result.verification_id)} label="Copy ID" copiedLabel="Copied" />}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row">
                <ButtonLink href="/requests" variant="primary">Back to requests</ButtonLink>
                <ButtonLink href="/dashboard" variant="secondary">Dashboard</ButtonLink>
              </div>
            </div>
          )}
        </Card>
      </div>
    </Layout>
  )
}
