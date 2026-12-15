import { useRouter } from 'next/router'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import Layout from '../../../src/components/Layout'
import api from '../../../src/api/api'
import { useRequireAuth } from '../../../src/hooks/useRequireAuth'
import { Alert } from '../../../src/components/ui/Alert'
import { Button } from '../../../src/components/ui/Button'
import { ButtonLink } from '../../../src/components/ui/Button'
import { Card } from '../../../src/components/ui/Card'
import { PageHeader } from '../../../src/components/ui/PageHeader'
import { Spinner } from '../../../src/components/ui/Spinner'
import { claimLabel } from '../../../src/lib/labels.mjs'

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
        setError('We could not load this request. It may have expired or already been reviewed.')
      } finally {
        setFetching(false)
      }
    }
    if (id && ready) void fetchRequest()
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
        router.push(approved ? `/verification/result/${id}` : '/requests')
      }, 650)
    } catch (err: any) {
      setError(err?.data?.error || err?.data?.detail || (approved ? 'We could not record your consent. Please try again.' : 'We could not record your decision. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  const claim = request?.claim ?? 'AGE_OVER_18'
  const isPending = request?.status === 'PENDING'
  const isApproved = request?.status === 'APPROVED'
  const isVerified = request?.status === 'VERIFIED'

  return (
    <Layout>
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader
          eyebrow="Your approval"
          title="Review this request"
          description="Approve once to share a verified result. The bank never receives your documents or personal details."
        />

        {fetching ? (
          <Card className="p-8">
            <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
              <Spinner />
              <span>Loading request...</span>
            </div>
          </Card>
        ) : (
          <Card className="p-6 sm:p-8">
            {error && <Alert tone="danger" className="mb-5">{error}</Alert>}

            {request && (
              <div className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-line bg-canvas p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Requesting bank</p>
                    <p className="mt-2 text-base font-semibold text-primary">{request.bank?.name || 'A bank'}</p>
                  </div>
                  <div className="rounded-lg border border-secondary/20 bg-secondary/5 p-4">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-secondary">Claim requested</p>
                    <p className="mt-2 text-base font-semibold text-primary">{claimLabel(claim)}</p>
                    <p className="mt-1 text-sm text-muted-foreground">The bank wants to confirm this claim is true.</p>
                  </div>
                </div>

                <div className="rounded-lg border border-success/20 bg-success/5 p-4">
                  <p className="text-sm font-semibold text-success">Only the result is shared</p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    If you approve, the bank receives a verified yes/no result, the claim, a timestamp, and a verification ID.
                  </p>
                  <ul className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                    {['Date of birth', 'ID number', 'Document image', 'Address'].map((item) => (
                      <li key={item} className="flex items-center gap-2">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-success" />
                        <span>Never shared: {item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {success ? (
                  <Alert tone="success" role="status">
                    {decision ? 'Approved. Generating your verification result...' : 'Decision recorded. Returning to your requests...'}
                  </Alert>
                ) : isVerified ? (
                  <Alert tone="info">
                    This request is already verified. <Link href={`/verification/result/${request.id}`} className="font-semibold underline underline-offset-4">View the result</Link>.
                  </Alert>
                ) : isApproved ? (
                  <Alert tone="info" title="You already approved this request.">
                    <p>Finish verification to generate the proof and send the result to the bank.</p>
                    <div className="mt-3">
                      <ButtonLink href={`/verification/result/${request.id}`} variant="primary" size="sm">Finish verification</ButtonLink>
                    </div>
                  </Alert>
                ) : !isPending ? (
                  <Alert tone="warning">
                    This request no longer needs your response{request.status ? ` (${request.status})` : ''}.{' '}
                    <Link href="/requests" className="font-semibold underline underline-offset-4">Back to requests</Link>.
                  </Alert>
                ) : (
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Button type="button" variant="primary" loading={loading} disabled={loading} onClick={() => submit(true)} className="flex-1">
                      {loading ? 'Recording your decision...' : 'Approve and verify'}
                    </Button>
                    <Button type="button" variant="secondary" disabled={loading} onClick={() => submit(false)} className="flex-1">
                      Deny
                    </Button>
                  </div>
                )}

                <Link href="/requests" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-secondary hover:underline">
                  Back to requests
                </Link>
              </div>
            )}
          </Card>
        )}
      </div>
    </Layout>
  )
}
