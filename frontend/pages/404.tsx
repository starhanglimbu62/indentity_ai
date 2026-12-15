import Layout from '../src/components/Layout'
import { ButtonLink } from '../src/components/ui/Button'
import { Card } from '../src/components/ui/Card'

export default function NotFoundPage() {
  return (
    <Layout>
      <div className="mx-auto max-w-2xl py-10 sm:py-16">
        <Card className="px-6 py-10 text-center sm:px-10">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">404</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-primary">Page not found</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
            The page you requested doesn’t exist or may have moved.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <ButtonLink href="/" variant="primary">
              Go to home
            </ButtonLink>
            <ButtonLink href="/dashboard" variant="secondary">
              Open dashboard
            </ButtonLink>
          </div>
        </Card>
      </div>
    </Layout>
  )
}
