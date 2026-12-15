import Link from 'next/link'
import Layout from '../src/components/Layout'
import { ButtonLink } from '../src/components/ui/Button'
import { Card } from '../src/components/ui/Card'

const steps = [
  {
    title: 'Verify once',
    description: 'Upload an identity document to create a reusable, verified credential.',
  },
  {
    title: 'Approve each request',
    description: 'A bank asks a yes/no question. You review it and decide every time.',
  },
  {
    title: 'Share only the result',
    description: 'The bank receives the verified claim — never your documents or personal details.',
  },
]

const trustPoints = [
  { title: 'Explicit consent', description: 'Nothing is shared until you approve the request.' },
  { title: 'Minimal disclosure', description: 'Banks get the answer they need, not your raw identity data.' },
  { title: 'Cryptographic binding', description: 'Proofs are tied to the request so results can be trusted.' },
  { title: 'Immutable record', description: 'Consent decisions are recorded for accountability.' },
]

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 text-success" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 10.5l3.2 3.2 7.8-7.5" />
    </svg>
  )
}

function XIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l8 8M14 6l-8 8" />
    </svg>
  )
}

export default function Home() {
  return (
    <Layout>
      <div className="mx-auto max-w-6xl py-8 sm:py-14">
        <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">Privacy-first identity</p>
            <h1 className="mt-4 max-w-2xl text-4xl font-bold tracking-tight text-primary sm:text-6xl">
              Prove what matters. Keep the rest private.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground">
              IdentityAI gives you one reusable identity. A bank asks a yes/no question, you approve it, and it receives the answer — not your documents.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href="/register" variant="primary">
                Create your identity
              </ButtonLink>
              <ButtonLink href="/bank" variant="secondary">
                I&apos;m a bank
              </ButtonLink>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">Demo build — identity providers are mocked.</p>
          </div>

          <Card className="p-6 sm:p-8">
            <div className="flex items-center justify-between gap-4 border-b border-line pb-5">
              <div>
                <p className="text-sm font-semibold text-primary">What a bank receives</p>
                <p className="mt-1 text-xs text-muted-foreground">Only the verified result</p>
              </div>
              <span className="inline-flex items-center rounded-full border border-success/20 bg-success/10 px-3 py-1 text-xs font-semibold text-success">
                Minimal disclosure
              </span>
            </div>

            <div className="mt-6 grid gap-6 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Shared</p>
                <ul className="mt-3 space-y-3 text-sm text-primary">
                  {['Verified result', 'Claim (e.g. Over 18)', 'Timestamp', 'Verification ID'].map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <CheckIcon />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Never shared</p>
                <ul className="mt-3 space-y-3 text-sm text-muted-foreground">
                  {['Date of birth', 'ID number', 'Document image', 'Address'].map((item) => (
                    <li key={item} className="flex items-center gap-2">
                      <XIcon />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
        </section>

        <section className="mt-16 sm:mt-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">How it works</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-primary sm:text-3xl">Simple for people. Clear for banks.</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {steps.map((step, index) => (
              <Card key={step.title} className="p-6">
                <p className="font-mono text-xs font-medium text-secondary">0{index + 1}</p>
                <h3 className="mt-3 text-lg font-semibold text-primary">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-16 grid gap-4 lg:grid-cols-2">
          <Card className="p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">For people</p>
            <h2 className="mt-3 text-2xl font-bold text-primary">One identity, under your control.</h2>
            <ul className="mt-5 space-y-3 text-sm text-muted-foreground">
              <li>Build a reusable verified identity once.</li>
              <li>Review every bank request before anything is shared.</li>
              <li>See exactly what was shared and when.</li>
            </ul>
            <div className="mt-6">
              <Link href="/register" className="text-sm font-semibold text-secondary underline decoration-secondary/30 underline-offset-4 hover:decoration-secondary">
                Create your identity
              </Link>
            </div>
          </Card>

          <Card className="p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">For banks</p>
            <h2 className="mt-3 text-2xl font-bold text-primary">Answers you can trust, without the data risk.</h2>
            <ul className="mt-5 space-y-3 text-sm text-muted-foreground">
              <li>Request verification using a customer account reference.</li>
              <li>Receive a verified claim result, not raw identity documents.</li>
              <li>Track request status with clear audit-friendly records.</li>
            </ul>
            <div className="mt-6">
              <Link href="/bank" className="text-sm font-semibold text-secondary underline decoration-secondary/30 underline-offset-4 hover:decoration-secondary">
                Open bank portal
              </Link>
            </div>
          </Card>
        </section>

        <section className="mt-16">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">Built for trust</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-primary sm:text-3xl">Designed around consent and minimization.</h2>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {trustPoints.map((point) => (
              <Card key={point.title} className="p-5">
                <h3 className="text-base font-semibold text-primary">{point.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{point.description}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-16">
          <Card className="flex flex-col items-start justify-between gap-6 bg-primary px-6 py-8 sm:flex-row sm:items-center sm:px-8">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-white">Ready to verify with confidence?</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">Create an identity or sign in to the bank portal to start a request.</p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <ButtonLink href="/register" variant="primary">
                Create your identity
              </ButtonLink>
              <ButtonLink href="/bank" variant="secondary" className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white">
                Open bank portal
              </ButtonLink>
            </div>
          </Card>
        </section>
      </div>
    </Layout>
  )
}
