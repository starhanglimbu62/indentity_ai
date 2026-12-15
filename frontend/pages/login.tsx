import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState } from 'react'
import Layout from '../src/components/Layout'
import { login } from '../src/api/api'
import { useAuth } from '../src/hooks/useAuth'
import { Alert } from '../src/components/ui/Alert'
import { Button } from '../src/components/ui/Button'
import { Card } from '../src/components/ui/Card'
import { PageHeader } from '../src/components/ui/PageHeader'
import { TextField } from '../src/components/ui/Field'

export default function Login() {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const { setToken } = useAuth()
  const nextPath = typeof router.query.next === 'string' && router.query.next.startsWith('/') ? router.query.next : '/dashboard'

  async function submit(e: any) {
    e.preventDefault()
    if (loading) return
    setError('')
    setLoading(true)
    try {
      const res = await login(identifier.trim(), password)
      setToken(res.access)
      router.push(nextPath)
    } catch (err: any) {
      setError(err?.message || 'Login failed. Check your details and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Layout>
      <div className="mx-auto max-w-md py-6 sm:py-10">
        <Card className="p-6 sm:p-8">
          <PageHeader
            eyebrow="Account"
            title="Log in"
            description="Access your identity workspace to review requests and manage your credentials."
          />

          {error && <Alert tone="danger" className="mt-6">{error}</Alert>}

          <form onSubmit={submit} className="mt-6 space-y-4">
            <TextField
              id="login-identifier"
              label="Username or email"
              name="username"
              type="text"
              autoComplete="username"
              placeholder="you@example.com"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
              disabled={loading}
            />
            <TextField
              id="login-password"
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
              {loading ? 'Signing in…' : 'Log in'}
            </Button>
          </form>

          <div className="mt-6 space-y-2 border-t border-line pt-5 text-sm text-muted-foreground">
            <p>
              New to IdentityAI?{' '}
              <Link href="/register" className="font-medium text-secondary hover:underline">
                Create an account
              </Link>
            </p>
            <p>
              Signing in as a bank?{' '}
              <Link href="/bank/login" className="font-medium text-secondary hover:underline">
                Bank sign in
              </Link>
            </p>
          </div>
        </Card>
      </div>
    </Layout>
  )
}
