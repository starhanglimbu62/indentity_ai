import Layout from '../../../src/components/Layout'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/router'
import api from '../../../src/api/api'
import type { BankRequestDetail } from '../../../src/api/api'
import { BANK_REQUEST_POLL_INTERVAL_MS, shouldPollBankRequest } from '../../../src/lib/bankRequestPolling.mjs'
import { Alert } from '../../../src/components/ui/Alert'
import { Button } from '../../../src/components/ui/Button'
import { ButtonLink } from '../../../src/components/ui/Button'
import { Card } from '../../../src/components/ui/Card'
import { CopyButton } from '../../../src/components/ui/CopyButton'
import { PageHeader } from '../../../src/components/ui/PageHeader'
import { Spinner } from '../../../src/components/ui/Spinner'
import { StatusBadge } from '../../../src/components/ui/StatusBadge'
import { claimLabel, requestStatusLabel, requestStatusTone } from '../../../src/lib/labels.mjs'

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

function statusMessage(status: string | undefined) {
  switch (status) {
    case 'PENDING':
      return { tone: 'warning' as const, title: 'Awaiting customer response', body: 'The request has been sent. This page will update when the customer responds.' }
    case 'APPROVED':
      return { tone: 'info' as const, title: 'Consent received — proof pending', body: 'The customer approved this request. The verified result will appear here once proof is completed.' }
    case 'VERIFIED':
      return { tone: 'success' as const, title: 'Verification successful', body: 'The claim was verified. Only this result was shared — no identity documents or personal details.' }
    case 'DENIED':
      return { tone: 'danger' as const, title: 'Request declined', body: 'The customer declined to verify the requested claim.' }
    case 'EXPIRED':
      return { tone: 'warning' as const, title: 'Request expired', body: 'This request expired before it was completed. Create a new request if you still need verification.' }
    default:
      return { tone: 'info' as const, title: 'Request status', body: 'Refresh to check for updates.' }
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
    if (id && typeof window !== 'undefined' && sessionStorage.getItem('bank') && sessionStorage.getItem('bank_access')) {
      setLoading(true)
      void fetchRequest()
    }
  }, [id, fetchRequest])

  useEffect(() => {
    if (!request || !shouldPollBankRequest(request.status)) return
    const timer = setInterval(() => { void fetchRequest() }, BANK_REQUEST_POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [fetchRequest, request])

  const message = statusMessage(request?.status)

  return (
    <Layout>
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader
          eyebrow="Bank portal"
          title="Request details"
          description="Track a verification request. The customer must approve before any result is shared."
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => void fetchRequest(true)} loading={refreshing} disabled={refreshing || loading}>
                {refreshing ? 'Refreshing...' : 'Refresh status'}
              </Button>
              <ButtonLink href="/bank/dashboard" variant="ghost" size="sm">Back to dashboard</ButtonLink>
            </>
          }
        />

        {loading && !request && (
          <Card className="p-8">
            <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
              <Spinner />
              <span>Loading request...</span>
            </div>
          </Card>
        )}

        {error && <Alert tone="danger">{error}</Alert>}

        {request && (
          <>
            <Alert tone={message.tone} title={message.title}>{message.body}</Alert>

            <Card className="p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Status</p>
                  <div className="mt-2">
                    <StatusBadge tone={requestStatusTone(request.status)}>{requestStatusLabel(request.status, 'bank')}</StatusBadge>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground">
                  {shouldPollBankRequest(request.status) ? <span className="inline-flex items-center gap-2"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-secondary" />Auto-refreshing</span> : <span>Final status</span>}
                </div>
              </div>

              <dl className="mt-6 grid gap-5 border-t border-line pt-5 sm:grid-cols-2">
                <div>
                  <dt className="text-sm text-muted-foreground">Claim</dt>
                  <dd className="mt-1 text-sm font-medium text-primary">{claimLabel(request.claim)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Created</dt>
                  <dd className="mt-1 text-sm font-medium text-primary">{formatDate(request.created_at)}</dd>
                </div>
                <div>
                  <dt className="text-sm text-muted-foreground">Verified</dt>
                  <dd className="mt-1 text-sm font-medium text-primary">{formatDate(request.verified_at)}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-sm text-muted-foreground">Request ID</dt>
                  <dd className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="break-all font-mono text-xs text-primary">{request.id}</span>
                    <CopyButton value={request.id} label="Copy ID" copiedLabel="Copied" />
                  </dd>
                </div>
              </dl>
            </Card>

            <div className="flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/bank/request" variant="primary">Create another request</ButtonLink>
              <ButtonLink href="/bank/dashboard" variant="secondary">Back to dashboard</ButtonLink>
            </div>
          </>
        )}
      </div>
    </Layout>
  )
}
