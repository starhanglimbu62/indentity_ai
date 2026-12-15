import Link from 'next/link'
import Layout from '../../src/components/Layout'
import { useEffect, useState } from 'react'
import api from '../../src/api/api'
import { useRequireAuth } from '../../src/hooks/useRequireAuth'
import { Alert } from '../../src/components/ui/Alert'
import { ButtonLink } from '../../src/components/ui/Button'
import { Card } from '../../src/components/ui/Card'
import { EmptyState } from '../../src/components/ui/EmptyState'
import { PageHeader } from '../../src/components/ui/PageHeader'
import { Spinner } from '../../src/components/ui/Spinner'

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

export default function NotificationsPage() {
  const ready = useRequireAuth()
  const [notifications, setNotifications] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const fetchNotifications = async () => {
      try {
        const data = (await api.getNotifications()) as any[]
        setNotifications(data)
        setLoading(false)

        const unread = data.filter((item) => !item.is_read)
        if (unread.length > 0) {
          await Promise.allSettled(unread.map((item) => api.markNotificationAsRead(item.id)))
          setNotifications((current) => current.map((item) => ({ ...item, is_read: true })))
        }
      } catch (err: any) {
        setError(err?.data?.detail || err?.data?.error || 'We could not load your notifications. Please try again.')
        setLoading(false)
      }
    }
    if (ready) void fetchNotifications()
  }, [ready])

  const unreadCount = notifications.filter((n) => !n.is_read).length

  return (
    <Layout>
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader
          eyebrow="Alerts"
          title="Notifications"
          description="Requests and results that need your attention."
          actions={<Link href="/dashboard" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-secondary hover:underline">Back to dashboard</Link>}
        />

        {loading && (
          <Card className="p-8">
            <div className="flex items-center gap-3 text-sm text-muted-foreground" role="status" aria-live="polite">
              <Spinner />
              <span>Loading notifications...</span>
            </div>
          </Card>
        )}

        {error && <Alert tone="danger">{error}</Alert>}

        {!loading && !error && notifications.length === 0 && (
          <EmptyState title="No notifications yet" description="When a bank sends a request or a result is ready, you'll see it here.">
            <ButtonLink href="/dashboard" variant="secondary">Back to dashboard</ButtonLink>
          </EmptyState>
        )}

        {!loading && !error && notifications.length > 0 && (
          <div className="space-y-3">
            {unreadCount > 0 && (
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-primary">{unreadCount}</span> unread
              </p>
            )}
            <ul className="space-y-3">
              {notifications.map((notif) => {
                const isResult = notif.type === 'VERIFICATION_RESULT'
                return (
                  <li key={notif.id}>
                    <Card className="p-5">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex items-start gap-2">
                            {!notif.is_read && <span aria-label="Unread" className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-secondary" />}
                            <div>
                              <p className="font-semibold text-primary">{notif.title}</p>
                              <p className="mt-1 text-sm leading-6 text-muted-foreground">{notif.message}</p>
                              <p className="mt-2 text-xs text-muted-foreground">{formatDate(notif.created_at)}</p>
                            </div>
                          </div>
                        </div>
                        {notif.verification_request_id && (
                          <ButtonLink
                            href={isResult ? `/verification/result/${notif.verification_request_id}` : `/verification/consent/${notif.verification_request_id}`}
                            variant={isResult ? 'secondary' : 'primary'}
                            size="sm"
                            className="shrink-0"
                          >
                            {isResult ? 'View result' : 'Review'}
                          </ButtonLink>
                        )}
                      </div>
                    </Card>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
    </Layout>
  )
}
