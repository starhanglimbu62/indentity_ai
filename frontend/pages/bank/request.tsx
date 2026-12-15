import Layout from '../../src/components/Layout'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import api from '../../src/api/api'
import { Alert } from '../../src/components/ui/Alert'
import { Button } from '../../src/components/ui/Button'
import { Card } from '../../src/components/ui/Card'
import { PageHeader } from '../../src/components/ui/PageHeader'
import { SelectField, TextField } from '../../src/components/ui/Field'
import Link from 'next/link'

type Bank = { id: string; name: string; bank_code?: string }

const ACCOUNT_REFERENCE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default function BankRequestPage() {
  const router = useRouter()
  const [bank, setBank] = useState<Bank | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [accountReference, setAccountReference] = useState('')
  const [claim, setClaim] = useState('AGE_OVER_18')

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const bankData = sessionStorage.getItem('bank')
      const bankAccessToken = sessionStorage.getItem('bank_access')
      if (!bankData || !bankAccessToken) router.push('/bank/login')
      else setBank(JSON.parse(bankData))
    }
  }, [router])

  const submit = async (e: any) => {
    e.preventDefault()
    if (loading) return
    setError(null)
    setFieldError(null)

    const ref = accountReference.trim()
    if (!ref) {
      setFieldError('Enter the customer account reference.')
      return
    }
    if (!ACCOUNT_REFERENCE_PATTERN.test(ref)) {
      setFieldError('Account references look like xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.')
      return
    }
    if (!claim) {
      setError('Select a claim to request.')
      return
    }
    if (!bank?.id) {
      setError('Your bank session has expired. Please sign in again.')
      return
    }

    setLoading(true)
    try {
      const result = await api.createVerificationRequest({
        account_reference: ref,
        claim,
      })
      await router.push(`/bank/requests/${result.id}`)
    } catch (err: any) {
      const message = err?.data?.error || err?.data?.detail || err?.data?.account_reference?.[0] || 'Request creation failed. Check the reference and try again.'
      setError(typeof message === 'string' ? message : 'Request creation failed. Check the reference and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Layout>
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader
          eyebrow="Bank portal"
          title="Create verification request"
          description="Ask a customer to confirm a claim. The customer supplies their account reference from their IdentityAI dashboard."
          actions={<Link href="/bank/dashboard" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-secondary hover:underline">Back to dashboard</Link>}
        />

        <Card className="p-6 sm:p-8">
          <form className="space-y-5" onSubmit={submit}>
            <TextField
              id="account-reference"
              label="Customer account reference"
              name="account_reference"
              type="text"
              value={accountReference}
              onChange={(e) => { setAccountReference(e.target.value.trim()); setFieldError(null) }}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              autoComplete="off"
              spellCheck={false}
              required
              disabled={loading}
              error={fieldError || undefined}
              hint="The customer copies this from their dashboard. It does not reveal their name or email."
            />

            <SelectField
              id="verification-claim"
              label="Claim to verify"
              name="claim"
              value={claim}
              onChange={(e) => setClaim(e.target.value)}
              required
              disabled={loading}
              hint="The customer will be asked to confirm this claim without revealing their underlying personal data."
            >
              <option value="AGE_OVER_18">Over 18</option>
            </SelectField>

            {error && <Alert tone="danger">{error}</Alert>}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <Button type="submit" variant="primary" loading={loading} disabled={loading}>
                {loading ? 'Creating request...' : 'Create request'}
              </Button>
              <p className="text-xs text-muted-foreground">The customer will be notified to review and approve.</p>
            </div>
          </form>
        </Card>
      </div>
    </Layout>
  )
}
