import Layout from '../../src/components/Layout'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/router'
import api from '../../src/api/api'
import type { BankRequestSummary } from '../../src/api/api'
import { Alert } from '../../src/components/ui/Alert'
import { Button } from '../../src/components/ui/Button'
import { ButtonLink } from '../../src/components/ui/Button'
import { Card } from '../../src/components/ui/Card'
import { EmptyState } from '../../src/components/ui/EmptyState'
import { PageHeader } from '../../src/components/ui/PageHeader'
import { Spinner } from '../../src/components/ui/Spinner'
import { StatusBadge } from '../../src/components/ui/StatusBadge'
import { claimLabel, requestStatusLabel, requestStatusTone } from '../../src/lib/labels.mjs'

type Bank = { id: string; name: string; bank_code?: string }

function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString()
}

export default function BankDashboard() {
  const router = useRouter()
  const [bank, setBank] = useState<Bank | null>(null)
  const [requests, setRequests] = useState<BankRequestSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const bankData = sessionStorage.getItem('bank')
      const bankAccessToken = sessionStorage.getItem('bank_access')
      if (!bankData || !bankAccessToken) router.push('/bank/login')
      else setBank(JSON.parse(bankData))
    }
  }, [router])

  const fetchRequests = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await api.getBankRequests()
      setRequests(data)
    } catch {
      setError('We could not load requests. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { if (bank) void fetchRequests() }, [bank, fetchRequests])

  const handleLogout = () => {
    sessionStorage.removeItem('bank')
    sessionStorage.removeItem('bank_access')
    sessionStorage.removeItem('bank_refresh')
    sessionStorage.removeItem('bank_api_key')
    router.push('/bank/login')
  }

  const counts = useMemo(() => ({
    total: requests.length,
    awaiting: requests.filter((r) => r.status === 'PENDING').length,
    consented: requests.filter((r) => r.status === 'APPROVED').length,
    verified: requests.filter((r) => r.status === 'VERIFIED').length,
  }), [requests])

  return (
    <Layout>
      <div className="space-y-6">
        <PageHeader
          eyebrow="Bank portal"
          title={bank?.name || 'Bank dashboard'}
          description="Track verification requests and their status."
          actions={
            <>
              <ButtonLink href="/bank/request" variant="primary" size="sm">New request</ButtonLink>
              <Button variant="secondary" size="sm" onClick={() => void fetchRequests()} loading={loading} disabled={loading}>
                {loading ? 'Refreshing...' : 'Refresh'}
              </Button>
              <Button variant="ghost" size="sm" onClick={handleLogout}>Sign out</Button>
            </>
          }
        />

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'Total requests', value: counts.total },
            { label: 'Awaiting customer', value: counts.awaiting },
            { label: 'Consent received', value: counts.consented },
            { label: 'Verified', value: counts.verified },
          ].map((item) => (
            <Card key={item.label} className="p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">{item.label}</p>
              <p className="mt-2 text-2xl font-semibold text-primary">{item.value}</p>
            </Card>
          ))}
        </div>

        <Card className="p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-primary">Verification requests</h2>
              <p className="mt-1 text-sm text-muted-foreground">Only the verified claim result is shared with you.</p>
            </div>
          </div>

          {loading && requests.length === 0 && (
            <div className="mt-6 flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
              <Spinner />
              <span>Loading requests...</span>
            </div>
          )}

          {error && <Alert tone="danger" className="mt-4">{error}</Alert>}

          {!loading && !error && requests.length === 0 && (
            <div className="mt-6">
              <EmptyState title="No verification requests yet" description="Create a request using a customer's account reference. They’ll review and approve it before any result is shared.">
                <ButtonLink href="/bank/request" variant="primary">Create your first request</ButtonLink>
              </EmptyState>
            </div>
          )}

          {!error && requests.length > 0 && (
            <>
              <ul className="mt-6 space-y-3 md:hidden">
                {requests.map((req) => (
                  <li key={req.id}>
                    <Card className="p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-primary">{claimLabel(req.claim)}</p>
                          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{req.id}</p>
                        </div>
                        <StatusBadge tone={requestStatusTone(req.status)}>{requestStatusLabel(req.status, 'bank')}</StatusBadge>
                      </div>
                      <p className="mt-3 text-xs text-muted-foreground">Created {formatDate(req.created_at)}</p>
                      <div className="mt-4">
                        <ButtonLink href={`/bank/requests/${req.id}`} variant="secondary" size="sm" className="w-full">View request</ButtonLink>
                      </div>
                    </Card>
                  </li>
                ))}
              </ul>

              <div className="mt-6 hidden overflow-x-auto md:block">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left">
                      <th className="px-3 py-3 font-semibold text-primary">Claim</th>
                      <th className="px-3 py-3 font-semibold text-primary">Status</th>
                      <th className="px-3 py-3 font-semibold text-primary">Created</th>
                      <th className="px-3 py-3 font-semibold text-primary">Request ID</th>
                      <th className="px-3 py-3 font-semibold text-primary">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((req) => (
                      <tr key={req.id} className="border-b border-line/70 align-top">
                        <td className="px-3 py-4 text-primary">{claimLabel(req.claim)}</td>
                        <td className="px-3 py-4"><StatusBadge tone={requestStatusTone(req.status)}>{requestStatusLabel(req.status, 'bank')}</StatusBadge></td>
                        <td className="px-3 py-4 text-muted-foreground">{formatDate(req.created_at)}</td>
                        <td className="px-3 py-4 font-mono text-xs text-muted-foreground"><span className="block max-w-[16rem] truncate">{req.id}</span></td>
                        <td className="px-3 py-4">
                          <button onClick={() => router.push(`/bank/requests/${req.id}`)} className="min-h-[44px] text-sm font-semibold text-secondary hover:underline">
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
      </div>
    </Layout>
  )
}
