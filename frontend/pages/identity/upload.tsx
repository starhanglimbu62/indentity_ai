import Link from 'next/link'
import Layout from '../../src/components/Layout'
import { DragEvent, FormEvent, useRef, useState } from 'react'
import { uploadIdentity } from '../../src/api/api'
import { useRequireAuth } from '../../src/hooks/useRequireAuth'

const MAX_FILE_SIZE = 10 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.pdf']

type Step = 'choose' | 'verifying' | 'done'

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export default function Upload() {
  const ready = useRequireAuth()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<any>(null)
  const [step, setStep] = useState<Step>('choose')
  const [dragActive, setDragActive] = useState(false)

  const validateClientFile = (candidate: File) => {
    const dotIndex = candidate.name.lastIndexOf('.')
    const ext = dotIndex >= 0 ? candidate.name.slice(dotIndex).toLowerCase() : ''

    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      throw new Error('Unsupported file type. Use JPG, JPEG, PNG, or PDF.')
    }

    if (candidate.size > MAX_FILE_SIZE) {
      throw new Error('The uploaded document exceeds the 10MB file limit.')
    }
  }

  const selectFile = (candidate: File | null) => {
    setError(null)
    setResult(null)
    setStep('choose')

    if (!candidate) {
      setFile(null)
      return
    }

    try {
      validateClientFile(candidate)
      setFile(candidate)
    } catch (err: any) {
      setFile(null)
      setError(err?.message || 'That file cannot be used.')
    }
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragActive(false)
    if (loading) return
    selectFile(event.dataTransfer.files?.[0] ?? null)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)

    if (!ready || loading) return

    if (!file) {
      setError('Please choose a file to continue.')
      return
    }

    try {
      setStep('verifying')
      setLoading(true)

      const formData = new FormData()
      formData.append('document_file', file)
      formData.append('document_type', 'CITIZENSHIP')

      const response = await uploadIdentity(formData)
      setResult(response)
      setStep('done')
    } catch (err: any) {
      const message =
        err?.data?.document_file?.[0] ||
        err?.data?.error ||
        err?.message ||
        'We could not verify that document. Please try again.'
      setStep('choose')
      setError(message)
    } finally {
      setLoading(false)
    }
  }

  const steps: Array<{ key: Step; label: string }> = [
    { key: 'choose', label: 'Choose document' },
    { key: 'verifying', label: 'Verify' },
    { key: 'done', label: 'Done' },
  ]
  const stepIndex = steps.findIndex((item) => item.key === step)

  return (
    <Layout>
      <div className="mx-auto max-w-2xl">
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">
            Identity verification
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Verify your identity once
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-6 text-slate-500">
            Upload a clear citizenship document. We will check it and create a
            reusable credential so future requests only need your approval.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
            {steps.map((item, index) => {
              const isCurrent = index === stepIndex
              const isDone = index < stepIndex
              return (
                <div
                  key={item.key}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`rounded-lg px-3 py-2 text-center ${
                    isCurrent
                      ? 'bg-indigo-50 text-indigo-700'
                      : isDone
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.label}
                </div>
              )
            })}
          </div>

          {step === 'done' && result ? (
            <div className="mt-8" aria-live="polite">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
                <p className="flex items-center gap-2 text-lg font-bold text-emerald-900">
                  <span aria-hidden="true">✓</span>
                  You&apos;re verified
                </p>
                <p className="mt-2 text-sm leading-6 text-emerald-800">
                  Your credential is ready. Banks can now request age
                  verification, and you stay in control of every request.
                </p>
              </div>

              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <Link
                  href="/credentials"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-indigo-600 px-4 font-semibold text-white transition hover:bg-indigo-700"
                >
                  View my credentials
                </Link>
                <Link
                  href="/dashboard"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-slate-300 px-4 font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Back to dashboard
                </Link>
              </div>

              {result.credential_id && (
                <details className="mt-5 text-xs text-slate-500">
                  <summary className="cursor-pointer font-medium text-slate-600">
                    Technical details
                  </summary>
                  <p className="mt-2 break-all font-mono">
                    Credential ID: {result.credential_id}
                  </p>
                </details>
              )}
            </div>
          ) : (
            <form className="mt-8" onSubmit={submit}>
              <label
                htmlFor="identity-document"
                className="block text-sm font-semibold text-slate-700"
              >
                Choose a document
              </label>

              <div
                role="button"
                tabIndex={0}
                aria-label="Choose or drop an identity document"
                onClick={() => inputRef.current?.click()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    inputRef.current?.click()
                  }
                }}
                onDragEnter={(event) => {
                  event.preventDefault()
                  setDragActive(true)
                }}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={(event) => {
                  event.preventDefault()
                  setDragActive(false)
                }}
                onDrop={handleDrop}
                className={`mt-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
                  dragActive
                    ? 'border-indigo-400 bg-indigo-50'
                    : 'border-slate-300 bg-slate-50 hover:border-indigo-300 hover:bg-indigo-50'
                }`}
              >
                <span className="text-3xl" aria-hidden="true">
                  ↑
                </span>
                <span className="mt-3 text-sm font-semibold text-slate-800">
                  Drag and drop your document here
                </span>
                <span className="mt-1 text-sm text-slate-500">
                  or click to choose a file
                </span>
                <span className="mt-3 text-xs text-slate-500">
                  JPG, JPEG, PNG, or PDF up to 10MB
                </span>
              </div>

              <input
                ref={inputRef}
                id="identity-document"
                type="file"
                accept="image/png,image/jpeg,.pdf"
                onChange={(event) => selectFile(event.target.files?.[0] ?? null)}
                className="sr-only"
              />

              {file && (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {file.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatFileSize(file.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFile(null)
                      if (inputRef.current) inputRef.current.value = ''
                    }}
                    className="flex min-h-[40px] items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Remove
                  </button>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !ready || !file}
                className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-3 font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading && (
                  <span
                    aria-hidden="true"
                    className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
                  />
                )}
                {loading ? 'Verifying your document...' : 'Verify document'}
              </button>

              {loading && (
                <p
                  role="status"
                  className="mt-3 text-center text-xs text-slate-500"
                >
                  This usually takes a few seconds. Please keep this page open.
                </p>
              )}
            </form>
          )}
        </div>
      </div>
    </Layout>
  )
}
