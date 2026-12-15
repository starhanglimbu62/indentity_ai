import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState } from 'react'
import Layout from '../../src/components/Layout'
import { bankLogin } from '../../src/api/api'
import { Alert } from '../../src/components/ui/Alert'
import { Button } from '../../src/components/ui/Button'
import { Card } from '../../src/components/ui/Card'
import { PageHeader } from '../../src/components/ui/PageHeader'
import { TextField } from '../../src/components/ui/Field'

export default function BankLogin() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const onSubmit = async (e: any) => {
    e.preventDefault()
    if (loading) return
    setError('')
    setLoading(true)
    try {
      const result = await bankLogin(email.trim(), password)
      sessionStorage.setItem('bank', JSON.stringify(result.bank))
      sessionStorage.setItem('bank_access', result.access)
      sessionStorage.setItem('bank_refresh', result.refresh)
      sessionStorage.removeItem('bank_api_key')
      router.push('/bank/dashboard')
    } catch (err: any) {
      setError(err?.message || 'Login failed. Check your credentials and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Layout>
      <div className="mx-auto max-w-md py-6 sm:py-10">
        <Card className="p-6 sm:p-8">
          <PageHeader
            eyebrow="Bank portal"
            title="Bank sign in"
            description="Sign in to create verification requests and view results."
          />

          {error && <Alert tone="danger" className="mt-6">{error}</Alert>}

          <form onSubmit={onSubmit} className="mt-6 space-y-4">
            <TextField
              id="bank-email"
              label="Work email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="you@bank.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={loading}
            />
            <TextField
              id="bank-password"
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={loading}
            />
            <Button type="submit" variant="primary" loading={loading} className="w-full">
              {loading ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>

          <div className="mt-6 border-t border-line pt-5 text-sm text-muted-foreground">
            <p>
              Looking for your personal account?{' '}
              <Link href="/login" className="font-medium text-secondary hover:underline">
                Customer sign in
              </Link>
            </p>
          </div>
        </Card>
      </div>
    </Layout>
  )
}
