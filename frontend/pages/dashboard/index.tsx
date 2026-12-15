import Link from 'next/link'
import Layout from '../../src/components/Layout'
import { useEffect, useState } from 'react'
import api from '../../src/api/api'
import type { CredentialSummary, VerificationRequestSummary } from '../../src/api/api'
import { useRequireAuth } from '../../src/hooks/useRequireAuth'
import { Alert } from '../../src/components/ui/Alert'
import { ButtonLink } from '../../src/components/ui/Button'
import { Card } from '../../src/components/ui/Card'
import { CopyButton } from '../../src/components/ui/CopyButton'
import { PageHeader } from '../../src/components/ui/PageHeader'
import { Spinner } from '../../src/components/ui/Spinner'
import { StatusBadge } from '../../src/components/ui/StatusBadge'
import { claimLabel, requestStatusLabel, requestStatusTone } from '../../src/lib/labels.mjs'

function formatDate(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
}

export default function Dashboard() {
  const ready = useRequireAuth()
  const [notifications, setNotifications] = useState<any[]>([])
  const [requests, setRequests] = useState<VerificationRequestSummary[]>([])
  const [credentials, setCredentials] = useState<CredentialSummary[]>([])
  const [accountReference, setAccountReference] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    let active = true
    const load = async () => {
      const [notificationsResult, requestsResult, credentialsResult, profileResult] = await Promise.allSettled([
        api.getNotifications(),
        api.getVerificationRequests(),
        api.getCredentials(),
        api.getAccountProfile(),
      ])
      if (!active) return
      if (notificationsResult.status === 'fulfilled') setNotifications(notificationsResult.value as any[])
      if (requestsResult.status === 'fulfilled') setRequests(requestsResult.value)
      else setError('We could not load your requests. Please refresh to try again.')
      if (credentialsResult.status === 'fulfilled') setCredentials(credentialsResult.value)
      if (profileResult.status === 'fulfilled') setAccountReference(profileResult.value.account_reference)
      setLoading(false)
    }
    void load()
    return () => { active = false }
  }, [ready])

  const pendingNotifications = notifications.filter((item) => !item.is_read).length
  const pendingRequests = requests
    .filter((request) => request.status === 'PENDING')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  const hasCredential = credentials.some((credential) => credential.status === 'ACTIVE' && credential.is_active && (!credential.expires_at || new Date(credential.expires_at).getTime() > Date.now()))

  const nextStep = !hasCredential
    ? { title: 'Verify your identity', description: 'Upload a document once to create a reusable verified credential.', href: '/identity/upload', action: 'Verify identity' }
    : pendingRequests.length > 0
      ? { title: `${pendingRequests.length} request${pendingRequests.length === 1 ? '' : 's'} need your review`, description: 'A bank is waiting for your decision. Nothing is shared until you approve.', href: '/requests', action: 'Review requests' }
      : { title: "You're all caught up", description: 'No requests need your attention right now.', href: '/requests', action: 'View requests' }

  return (
    <Layout>
      <div className="space-y-6">
        <PageHeader
          eyebrow="Identity workspace"
          title="Your identity workspace"
          description="Manage your account reference, review requests, and see your verified credentials."
          actions={!loading && <StatusBadge tone={hasCredential ? 'success' : 'warning'}>{hasCredential ? 'Verified' : 'Not verified'}</StatusBadge>}
        />

        {error && (
          <Alert tone="danger" title="Could not load everything">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p>{error}</p>
              <button type="button" onClick={() => window.location.reload()} className="text-sm font-semibold underline underline-offset-4">Refresh</button>
            </div>
          </Alert>
        )}

        {loading ? (
          <Card className="p-8">
            <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
              <Spinner />
              <span>Loading your workspace...</span>
            </div>
          </Card>
        ) : (
          <>
            <Card className="p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Your account reference</p>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                    Share this reference with a bank so it can request your verification. It does not reveal your name, email, or identity data.
                  </p>
                  <p className="mt-4 break-all rounded-lg border border-line bg-canvas px-3 py-3 font-mono text-sm text-primary">
                    {accountReference || 'Unavailable'}
                  </p>
                </div>
                {accountReference && <CopyButton value={accountReference} label="Copy reference" copiedLabel="Copied" className="shrink-0" />}
              </div>
            </Card>

            <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
              <Card className="p-6">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Next step</p>
                <h2 className="mt-2 text-xl font-semibold text-primary">{nextStep.title}</h2>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{nextStep.description}</p>
                <div className="mt-5">
                  <ButtonLink href={nextStep.href} variant="primary">{nextStep.action}</ButtonLink>
                </div>
              </Card>

              <Card className="p-6">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">At a glance</p>
                <dl className="mt-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
                  <div className="flex items-center justify-between gap-4 border-b border-line pb-3 last:border-0 last:pb-0">
                    <dt className="text-sm text-muted-foreground">Requests waiting</dt>
                    <dd className="text-sm font-semibold text-primary">{pendingRequests.length}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 border-b border-line pb-3 last:border-0 last:pb-0">
                    <dt className="text-sm text-muted-foreground">Active credentials</dt>
                    <dd className="text-sm font-semibold text-primary">{credentials.filter(c => c.is_active && c.status === 'ACTIVE').length}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-sm text-muted-foreground">Unread alerts</dt>
                    <dd className="text-sm font-semibold text-primary">{pendingNotifications}</dd>
                  </div>
                </dl>
              </Card>
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              <Card className="p-5">
                <p className="text-sm font-semibold text-primary">Requests</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">Review and respond to bank verification requests.</p>
                <Link href="/requests" className="mt-4 inline-flex min-h-[44px] items-center text-sm font-semibold text-secondary hover:underline">Open requests</Link>
              </Card>
              <Card className="p-5">
                <p className="text-sm font-semibold text-primary">Credentials</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">See the credentials you can use for verification.</p>
                <Link href="/credentials" className="mt-4 inline-flex min-h-[44px] items-center text-sm font-semibold text-secondary hover:underline">View credentials</Link>
              </Card>
              <Card className="p-5">
                <p className="text-sm font-semibold text-primary">Alerts</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">Check updates and results that need your attention.</p>
                <Link href="/dashboard/notifications" className="mt-4 inline-flex min-h-[44px] items-center text-sm font-semibold text-secondary hover:underline">View alerts</Link>
              </Card>
            </div>

            {pendingRequests.length > 0 && (
              <Card className="p-6">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-semibold text-primary">Needs your review</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Approve or deny these requests. The bank only gets the result you allow.</p>
                  </div>
                  <ButtonLink href="/requests" variant="secondary" size="sm">See all</ButtonLink>
                </div>
                <ul className="mt-4 divide-y divide-line">
                  {pendingRequests.slice(0, 3).map((request) => (
                    <li key={request.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-primary">{request.bank?.name || 'A bank'}</p>
                          <StatusBadge tone={requestStatusTone(request.status)}>{requestStatusLabel(request.status, 'consumer')}</StatusBadge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {claimLabel(request.claim)} · Received {formatDate(request.created_at)}
                        </p>
                      </div>
                      <ButtonLink href={`/verification/consent/${request.id}`} variant="primary" size="sm">Review</ButtonLink>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
      </div>
    </Layout>
  )
}
