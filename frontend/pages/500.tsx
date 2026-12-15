import Layout from '../src/components/Layout'
import { Button } from '../src/components/ui/Button'
import { ButtonLink } from '../src/components/ui/Button'
import { Card } from '../src/components/ui/Card'

export default function ServerErrorPage() {
  return (
    <Layout>
      <div className="mx-auto max-w-2xl py-10 sm:py-16">
        <Card className="px-6 py-10 text-center sm:px-10">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">500</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-primary">Something went wrong</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
            We couldn’t load this page. Try again, or return to the home page.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Button variant="primary" onClick={() => window.location.reload()}>
              Try again
            </Button>
            <ButtonLink href="/" variant="secondary">
              Go to home
            </ButtonLink>
          </div>
        </Card>
      </div>
    </Layout>
  )
}
