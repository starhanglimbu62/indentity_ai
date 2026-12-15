import Link from 'next/link'
import { useRouter } from 'next/router'
import { useEffect, useState } from 'react'
import Layout from '../../src/components/Layout'
import { ButtonLink } from '../../src/components/ui/Button'
import { Card } from '../../src/components/ui/Card'

const steps = [
  { title: 'Customer shares a reference', description: 'The customer copies an account reference from their dashboard and gives it to you.' },
  { title: 'You create a request', description: 'Ask for a specific claim, like “Over 18”, using that reference.' },
  { title: 'Customer reviews and consents', description: 'The customer sees who is asking and approves or denies the request.' },
  { title: 'You receive the result', description: 'You get the verified claim result — not the customer’s documents or personal data.' },
]

const safeguards = [
  { title: 'Bank-scoped access', description: 'API access is scoped to the bank making the request.' },
  { title: 'Server-to-server flow', description: 'Requests are created from your backend, not from exposed customer data.' },
  { title: 'No raw identity data', description: 'Identity documents and personal fields stay with the customer.' },
  { title: 'Explicit consent', description: 'Every verification requires the customer’s approval.' },
]

export default function BankIndex() {
  const router = useRouter()
  const [hasSession, setHasSession] = useState(false)

  useEffect(() => {
    try {
      setHasSession(!!sessionStorage.getItem('bank') && !!sessionStorage.getItem('bank_access'))
    } catch {
      setHasSession(false)
    }
  }, [])

  return (
    <Layout>
      <div className="mx-auto max-w-6xl py-8 sm:py-14">
        <section className="grid items-start gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">For banks</p>
            <h1 className="mt-4 max-w-2xl text-4xl font-bold tracking-tight text-primary sm:text-5xl">
              Verify customers without collecting their data.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-muted-foreground">
              Request a claim from a customer’s account reference. They approve it, and you receive only the verified result.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href={hasSession ? '/bank/dashboard' : '/bank/login'} variant="primary">
                {hasSession ? 'Open bank dashboard' : 'Sign in to bank portal'}
              </ButtonLink>
              <ButtonLink href="/" variant="secondary">
                I&apos;m a customer
              </ButtonLink>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">Demo build — identity providers are mocked.</p>
          </div>

          <Card className="p-6 sm:p-8">
            <p className="text-sm font-semibold text-primary">What your team gets</p>
            <ul className="mt-4 space-y-4 text-sm">
              {['A clear yes/no claim result', 'Request status you can track', 'A verification record tied to consent', 'No document handling or storage burden'].map((item) => (
                <li key={item} className="flex items-start gap-3 text-muted-foreground">
                  <span aria-hidden="true" className="mt-1 h-1.5 w-1.5 rounded-full bg-secondary" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Card>
        </section>

        <section className="mt-16">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">How it works</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-primary sm:text-3xl">A simple request flow.</h2>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {steps.map((step, index) => (
              <Card key={step.title} className="p-6">
                <p className="font-mono text-xs font-medium text-secondary">0{index + 1}</p>
                <h3 className="mt-3 text-base font-semibold text-primary">{step.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{step.description}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-16">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">Security and control</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-primary sm:text-3xl">Built to reduce data exposure.</h2>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {safeguards.map((item) => (
              <Card key={item.title} className="p-5">
                <h3 className="text-base font-semibold text-primary">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.description}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-16">
          <Card className="flex flex-col items-start justify-between gap-6 border-secondary/20 bg-secondary/5 px-6 py-8 sm:flex-row sm:items-center sm:px-8">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-primary">Start with a customer reference.</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Sign in to create a verification request in minutes.</p>
            </div>
            <ButtonLink href={hasSession ? '/bank/dashboard' : '/bank/login'} variant="primary">
              {hasSession ? 'Open bank dashboard' : 'Sign in to bank portal'}
            </ButtonLink>
          </Card>
        </section>
      </div>
    </Layout>
  )
}
