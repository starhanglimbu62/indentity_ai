import Link from 'next/link'
import Layout from '../../src/components/Layout'
import { DragEvent, FormEvent, useRef, useState } from 'react'
import { uploadIdentity } from '../../src/api/api'
import { useRequireAuth } from '../../src/hooks/useRequireAuth'
import { Alert } from '../../src/components/ui/Alert'
import { Button } from '../../src/components/ui/Button'
import { ButtonLink } from '../../src/components/ui/Button'
import { Card } from '../../src/components/ui/Card'
import { PageHeader } from '../../src/components/ui/PageHeader'
import { cx } from '../../src/lib/cx'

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
    if (!ALLOWED_EXTENSIONS.includes(ext)) throw new Error('Unsupported file type. Use JPG, JPEG, PNG, or PDF.')
    if (candidate.size > MAX_FILE_SIZE) throw new Error('The uploaded document exceeds the 10MB file limit.')
  }

  const selectFile = (candidate: File | null) => {
    setError(null)
    setResult(null)
    setStep('choose')
    if (!candidate) { setFile(null); return }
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
    if (!file) { setError('Please choose a file to continue.'); return }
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
      const message = err?.data?.document_file?.[0] || err?.data?.error || err?.message || 'We could not verify that document. Please try again.'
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
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader
          eyebrow="Identity verification"
          title="Verify your identity once"
          description="Upload a clear citizenship document. We’ll check it and create a reusable credential so future requests only need your approval."
        />

        <Card className="p-6 sm:p-8">
          <div className="grid grid-cols-3 gap-2 text-xs font-semibold">
            {steps.map((item, index) => {
              const isCurrent = index === stepIndex
              const isDone = index < stepIndex
              return (
                <div
                  key={item.key}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={cx(
                    'rounded-lg px-3 py-2 text-center',
                    isCurrent ? 'bg-secondary/10 text-secondary' : isDone ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground'
                  )}
                >
                  {item.label}
                </div>
              )
            })}
          </div>

          {step === 'done' && result ? (
            <div className="mt-8" aria-live="polite">
              <Alert tone="success" title="You're verified">
                Your credential is ready. Banks can request a verification, and you stay in control of every request.
              </Alert>

              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <ButtonLink href="/credentials" variant="primary">View my credentials</ButtonLink>
                <ButtonLink href="/dashboard" variant="secondary">Back to dashboard</ButtonLink>
              </div>

              {result.credential_id && (
                <details className="mt-5 text-xs text-muted-foreground">
                  <summary className="cursor-pointer font-medium text-secondary">Technical details</summary>
                  <p className="mt-2 break-all font-mono">Credential ID: {result.credential_id}</p>
                </details>
              )}
            </div>
          ) : (
            <form className="mt-8" onSubmit={submit}>
              <label htmlFor="identity-document" className="block text-sm font-medium text-primary">Choose a document</label>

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
                onDragEnter={(e) => { e.preventDefault(); setDragActive(true) }}
                onDragOver={(e) => { e.preventDefault(); setDragActive(true) }}
                onDragLeave={(e) => { e.preventDefault(); setDragActive(false) }}
                onDrop={handleDrop}
                className={cx(
                  'mt-2 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition',
                  dragActive ? 'border-secondary bg-secondary/5' : 'border-line bg-canvas hover:border-secondary/40 hover:bg-muted/40'
                )}
              >
                <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-secondary">
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4l4 4M5 20h14" /></svg>
                </span>
                <span className="mt-3 text-sm font-semibold text-primary">Drag and drop your document here</span>
                <span className="mt-1 text-sm text-muted-foreground">or click to choose a file</span>
                <span className="mt-3 text-xs text-muted-foreground">JPG, JPEG, PNG, or PDF up to 10MB</span>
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
                <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-primary">{file.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{formatFileSize(file.size)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectFile(null)}
                    className="min-h-[44px] rounded-lg px-3 text-sm font-medium text-secondary hover:bg-muted"
                  >
                    Remove
                  </button>
                </div>
              )}

              {error && <Alert tone="danger" className="mt-4">{error}</Alert>}

              <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Button type="submit" variant="primary" loading={loading} disabled={!file || loading}>
                  {loading ? 'Verifying document…' : 'Verify document'}
                </Button>
                <p className="text-xs text-muted-foreground">Your document is used to create a credential. Only the verification result is shared.</p>
              </div>
            </form>
          )}
        </Card>

        <div>
          <Link href="/dashboard" className="text-sm font-semibold text-secondary hover:underline">Back to dashboard</Link>
        </div>
      </div>
    </Layout>
  )
}
