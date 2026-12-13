import Layout from '../../src/components/Layout'
import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import api from '../../src/api/api'
import type { BankLoginResponse } from '../../src/api/api'

export default function BankRequestPage() {
  const router = useRouter()
  const [bank, setBank] = useState<BankLoginResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedUserId, setSelectedUserId] = useState<string>('')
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
    if (!selectedUserId || !claim || !bank?.id) {
      setError(!bank?.id ? 'Your bank session has expired. Please sign in again.' : 'Please select a user and claim')
      return
    }

    setError(null)
    setLoading(true)

    try {
      const result = await api.createVerificationRequest({
        account_reference: selectedUserId,
        claim: claim
      })
      await router.push(`/bank/requests/${result.id}`)
    } catch (err: any) {
      setError(err?.data?.error || 'Request creation failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Layout>
      <div className="mx-auto max-w-2xl">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">Bank Portal</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">Create verification request</h1>
          <p className="mt-3 text-sm leading-6 text-slate-500">Request a specific claim while keeping the user&apos;s raw identity data private.</p>

          <form className="mt-8 space-y-6" onSubmit={submit}>
            <div>
              <label htmlFor="user-search" className="block text-sm font-semibold text-slate-700 mb-2">
                Account reference
              </label>
              <input
                id="user-search"
                type="text"
                value={selectedUserId}
                onChange={e => setSelectedUserId(e.target.value.trim())}
                placeholder="Enter the customer account reference..."
                className="w-full rounded-lg border border-slate-300 px-3 py-3 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
              />
              <p className="mt-2 text-xs text-slate-500">
                Obtain this identifier through your approved customer enrollment process.
              </p>
            </div>

            <div>
              <label htmlFor="verification-claim" className="block text-sm font-semibold text-slate-700 mb-2">
                Verification claim
              </label>
              <select
                id="verification-claim"
                value={claim}
                onChange={e => setClaim(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-3 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100"
              >
                <option value="AGE_OVER_18">Age Over 18</option>
              </select>
              <p className="mt-2 text-xs text-slate-500">
                The user will be asked to verify that they are over 18 years old without revealing their date of birth.
              </p>
            </div>

            {error && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <button
              disabled={loading || !selectedUserId || !claim}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />}
              {loading ? 'Creating request...' : 'Create request'}
            </button>
          </form>

          <button
            onClick={() => router.push('/bank/dashboard')}
            className="mt-4 flex min-h-[44px] w-full items-center justify-center text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            ← Back to dashboard
          </button>
        </div>
      </div>
    </Layout>
  )
}
