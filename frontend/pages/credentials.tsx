import Link from 'next/link'
import Layout from '../src/components/Layout'
import { useEffect, useState } from 'react'
import api from '../src/api/api'
import type { CredentialSummary } from '../src/api/api'
import { useRequireAuth } from '../src/hooks/useRequireAuth'
import { Alert } from '../src/components/ui/Alert'
import { ButtonLink } from '../src/components/ui/Button'
import { Card } from '../src/components/ui/Card'
import { CopyButton } from '../src/components/ui/CopyButton'
import { EmptyState } from '../src/components/ui/EmptyState'
import { PageHeader } from '../src/components/ui/PageHeader'
import { Spinner } from '../src/components/ui/Spinner'
import { StatusBadge } from '../src/components/ui/StatusBadge'

function formatDate(value: string | null | undefined) {
  if (!value) return 'No expiry set'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString()
}

export default function Credentials() {
  const ready = useRequireAuth()
  const [credentials, setCredentials] = useState<CredentialSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!ready) return
    setLoading(true)
    api.getCredentials()
      .then(setCredentials)
      .catch(() => setError('We could not load your credentials. Please try again.'))
      .finally(() => setLoading(false))
  }, [ready])

  return (
    <Layout>
      <div className="mx-auto max-w-4xl space-y-6">
        <PageHeader
          eyebrow="Your identity"
          title="Credentials"
          description="Verified credentials you can use to answer bank requests without sharing your source document."
          actions={<ButtonLink href="/identity/upload" variant="secondary" size="sm">Upload document</ButtonLink>}
        />

        {loading && (
          <Card className="p-8">
            <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
              <Spinner />
              <span>Loading credentials...</span>
            </div>
          </Card>
        )}

        {error && <Alert tone="danger">{error}</Alert>}

        {!loading && !error && credentials.length === 0 && (
          <EmptyState
            title="No credentials yet"
            description="Upload an identity document to create your first verified credential. It will be reusable for future requests."
          >
            <ButtonLink href="/identity/upload" variant="primary">Upload a document</ButtonLink>
          </EmptyState>
        )}

        {!loading && !error && credentials.length > 0 && (
          <ul className="space-y-3">
            {credentials.map((credential) => {
              const active = credential.status === 'ACTIVE' && credential.is_active
              return (
                <li key={credential.id}>
                  <Card className="p-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-primary">{credential.issuer || 'Verified credential'}</h2>
                          <StatusBadge tone={active ? 'success' : 'neutral'}>{active ? 'Active' : credential.status || 'Inactive'}</StatusBadge>
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">This credential proves a verified claim without exposing your source document.</p>
                      </div>
                      <CopyButton value={credential.id} label="Copy ID" copiedLabel="Copied" className="shrink-0" />
                    </div>
                    <dl className="mt-5 grid gap-4 border-t border-line pt-4 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-muted-foreground">Issued</dt>
                        <dd className="mt-1 font-medium text-primary">{formatDate(credential.issued_at)}</dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">Expires</dt>
                        <dd className="mt-1 font-medium text-primary">{credential.expires_at ? formatDate(credential.expires_at) : 'No expiry set'}</dd>
                      </div>
                      <div className="sm:col-span-1">
                        <dt className="text-muted-foreground">Credential ID</dt>
                        <dd className="mt-1 break-all font-mono text-xs text-primary">{credential.id}</dd>
                      </div>
                    </dl>
                  </Card>
                </li>
              )
            })}
          </ul>
        )}

        <div className="pt-2">
          <Link href="/dashboard" className="text-sm font-semibold text-secondary hover:underline">Back to dashboard</Link>
        </div>
      </div>
    </Layout>
  )
}
