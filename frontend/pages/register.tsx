import Link from 'next/link'
import { useRouter } from 'next/router'
import { useState } from 'react'
import Layout from '../src/components/Layout'
import { getApiErrorMessage, register } from '../src/api/api'
import { Alert } from '../src/components/ui/Alert'
import { Button } from '../src/components/ui/Button'
import { Card } from '../src/components/ui/Card'
import { PageHeader } from '../src/components/ui/PageHeader'
import { TextField } from '../src/components/ui/Field'

export default function Register() {
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    legalName: '',
    phoneNumber: '',
    password: '',
    confirmPassword: ''
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  function validateForm(): boolean {
    const newErrors: Record<string, string> = {}

    if (!formData.username.trim()) {
      newErrors.username = 'Username is required'
    } else if (formData.username.length < 3) {
      newErrors.username = 'Username must be at least 3 characters'
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required'
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Please enter a valid email address'
    }

    if (!formData.legalName.trim()) {
      newErrors.legalName = 'Legal name is required'
    }

    if (!formData.password) {
      newErrors.password = 'Password is required'
    } else if (formData.password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters'
    }

    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match'
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  async function submit(e: any) {
    e.preventDefault()
    if (loading) return

    if (!validateForm()) return

    setLoading(true)
    try {
      await register(formData.username, formData.password, {
        email: formData.email,
        legal_name: formData.legalName,
        phone_number: formData.phoneNumber
      })
      router.push('/login')
    } catch (err: any) {
      setErrors({ general: getApiErrorMessage(err, 'Registration failed. Please try again.') })
    } finally {
      setLoading(false)
    }
  }

  function handleChange(field: string, value: string) {
    setFormData(prev => ({ ...prev, [field]: value }))
    if (errors[field]) {
      setErrors(prev => {
        const next = { ...prev }
        delete next[field]
        return next
      })
    }
  }

  return (
    <Layout>
      <div className="mx-auto max-w-3xl py-6 sm:py-10">
        <Card className="p-6 sm:p-8">
          <PageHeader
            eyebrow="Get started"
            title="Create your account"
            description="Set up a reusable, privacy-first identity. You’ll confirm your details before anything is shared."
          />

          {errors.general && <Alert tone="danger" className="mt-6">{errors.general}</Alert>}

          <form onSubmit={submit} className="mt-6 space-y-5">
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-5">
                <TextField
                  id="register-legal-name"
                  label="Legal name"
                  name="legal_name"
                  type="text"
                  autoComplete="name"
                  placeholder="As shown on your ID"
                  value={formData.legalName}
                  onChange={(e) => handleChange('legalName', e.target.value)}
                  required
                  disabled={loading}
                  error={errors.legalName}
                  hint="Use the name on your identity document. It’s kept private."
                />
                <TextField
                  id="register-username"
                  label="Username"
                  name="username"
                  type="text"
                  autoComplete="username"
                  placeholder="Choose a username"
                  value={formData.username}
                  onChange={(e) => handleChange('username', e.target.value)}
                  required
                  disabled={loading}
                  error={errors.username}
                />
                <TextField
                  id="register-email"
                  label="Email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={formData.email}
                  onChange={(e) => handleChange('email', e.target.value)}
                  required
                  disabled={loading}
                  error={errors.email}
                />
                <TextField
                  id="register-phone"
                  label="Phone number (optional)"
                  name="phone_number"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+1 555 000 0000"
                  value={formData.phoneNumber}
                  onChange={(e) => handleChange('phoneNumber', e.target.value)}
                  disabled={loading}
                  error={errors.phoneNumber}
                />
              </div>

              <div className="space-y-5">
                <TextField
                  id="register-password"
                  label="Password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={formData.password}
                  onChange={(e) => handleChange('password', e.target.value)}
                  required
                  disabled={loading}
                  error={errors.password}
                />
                <TextField
                  id="register-confirm-password"
                  label="Confirm password"
                  name="confirm_password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={formData.confirmPassword}
                  onChange={(e) => handleChange('confirmPassword', e.target.value)}
                  required
                  disabled={loading}
                  error={errors.confirmPassword}
                />

                <div className="rounded-lg border border-line bg-canvas px-4 py-4 text-sm text-muted-foreground">
                  <p className="font-medium text-primary">What happens next</p>
                  <p className="mt-2 leading-6">After creating your account, you can verify your identity and share an account reference with a bank when you’re ready.</p>
                </div>
              </div>
            </div>

            <Button type="submit" variant="primary" loading={loading} className="w-full sm:w-auto">
              {loading ? 'Creating account…' : 'Create account'}
            </Button>
          </form>

          <div className="mt-6 space-y-2 border-t border-line pt-5 text-sm text-muted-foreground">
            <p>
              Already have an account?{' '}
              <Link href="/login" className="font-medium text-secondary hover:underline">
                Log in
              </Link>
            </p>
            <p>
              Representing a bank?{' '}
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
