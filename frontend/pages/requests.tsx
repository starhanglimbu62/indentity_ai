import Link from 'next/link'
import Layout from '../src/components/Layout'
import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../src/api/api'
import type { VerificationRequestSummary } from '../src/api/api'
import { useRequireAuth } from '../src/hooks/useRequireAuth'
import { Alert } from '../src/components/ui/Alert'
import { ButtonLink } from '../src/components/ui/Button'
import { Card } from '../src/components/ui/Card'
import { EmptyState } from '../src/components/ui/EmptyState'
import { PageHeader } from '../src/components/ui/PageHeader'
import { Spinner } from '../src/components/ui/Spinner'
import { StatusBadge } from '../src/components/ui/StatusBadge'
import { claimLabel, requestStatusLabel, requestStatusTone } from '../src/lib/labels.mjs'
import { cx } from '../src/lib/cx'

type Filter = 'all' | 'needs-review' | 'in-progress' | 'history'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'needs-review', label: 'Needs review' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'history', label: 'History' },
]

function formatDate(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

function matchesFilter(status: string, filter: Filter) {
  if (filter === 'all') return true
  if (filter === 'needs-review') return status === 'PENDING'
  if (filter === 'in-progress') return status === 'APPROVED'
  return status === 'VERIFIED' || status === 'DENIED' || status === 'EXPIRED'
}

export default function Requests() {
  const ready = useRequireAuth()
  const [requests, setRequests] = useState<VerificationRequestSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')

  const loadRequests = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.getVerificationRequests()
      const sorted = [...data].sort((a, b) => {
        const order: Record<string, number> = { PENDING: 0, APPROVED: 1, VERIFIED: 2, DENIED: 3, EXPIRED: 4 }
        const delta = (order[a.status] ?? 9) - (order[b.status] ?? 9)
        if (delta !== 0) return delta
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      })
      setRequests(sorted)
    } catch {
      setError('We could not load your requests. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { if (ready) void loadRequests() }, [ready, loadRequests])

  const filtered = useMemo(() => requests.filter((r) => matchesFilter(r.status, filter)), [requests, filter])

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-6">
        <PageHeader
          eyebrow="Verification requests"
          title="Review requests from banks"
          description="Approve a request to share a verified result. You can deny any request you don't recognize."
          actions={<Link href="/dashboard" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-secondary hover:underline">Back to dashboard</Link>}
        />

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter requests">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={cx(
                'min-h-[44px] rounded-full border px-4 text-sm font-medium transition',
                filter === item.id ? 'border-secondary bg-secondary/10 text-secondary' : 'border-line bg-surface text-muted-foreground hover:bg-muted hover:text-primary'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {loading && (
          <Card className="p-8">
            <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
              <Spinner />
              <span>Loading your requests...</span>
            </div>
          </Card>
        )}

        {error && (
          <Alert tone="danger" title="Could not load requests">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p>{error}</p>
              <button type="button" onClick={() => void loadRequests()} className="text-sm font-semibold underline underline-offset-4">Try again</button>
            </div>
          </Alert>
        )}

        {!loading && !error && requests.length === 0 && (
          <EmptyState
            title="No requests yet"
            description="When a bank asks you to confirm a claim, the request will appear here. If you haven't verified your identity yet, start there first."
          >
            <div className="flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/identity/upload" variant="primary">Verify my identity</ButtonLink>
              <ButtonLink href="/dashboard" variant="secondary">Back to dashboard</ButtonLink>
            </div>
          </EmptyState>
        )}

        {!loading && !error && requests.length > 0 && filtered.length === 0 && (
          <EmptyState title="No requests in this view" description="Try another filter to see more requests.">
            <button type="button" onClick={() => setFilter('all')} className="text-sm font-semibold text-secondary underline underline-offset-4">Show all requests</button>
          </EmptyState>
        )}

        {!loading && !error && filtered.length > 0 && (
          <ul className="space-y-3">
            {filtered.map((request) => {
              const isPending = request.status === 'PENDING'
              const isApproved = request.status === 'APPROVED'
              return (
                <li key={request.id}>
                  <Card className={cx('p-5', isPending && 'border-secondary/30')}>
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-primary">{request.bank?.name || 'A bank'}</h2>
                          <StatusBadge tone={requestStatusTone(request.status)}>{requestStatusLabel(request.status, 'consumer')}</StatusBadge>
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">Wants to confirm: <span className="font-medium text-primary">{claimLabel(request.claim)}</span></p>
                        <p className="mt-1 text-xs text-muted-foreground">Received {formatDate(request.created_at)}</p>
                        <details className="mt-3 text-xs text-muted-foreground">
                          <summary className="cursor-pointer font-medium text-secondary">Request details</summary>
                          <dl className="mt-2 space-y-1">
                            <div className="flex gap-2"><dt className="font-medium text-primary">Claim</dt><dd>{claimLabel(request.claim)}</dd></div>
                            <div className="flex gap-2"><dt className="font-medium text-primary">Request ID</dt><dd className="break-all font-mono">{request.id}</dd></div>
                          </dl>
                        </details>
                      </div>
                      <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                        {isPending && <ButtonLink href={`/verification/consent/${request.id}`} variant="primary" size="sm">Review and decide</ButtonLink>}
                        {isApproved && <ButtonLink href={`/verification/result/${request.id}`} variant="primary" size="sm">Finish verification</ButtonLink>}
                        {!isPending && !isApproved && <ButtonLink href={`/verification/result/${request.id}`} variant="secondary" size="sm">View result</ButtonLink>}
                      </div>
                    </div>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Layout>
  )
}
