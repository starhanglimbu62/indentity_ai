import Link from 'next/link'
import Layout from '../../src/components/Layout'
import { useEffect, useState } from 'react'
import api from '../../src/api/api'
import { useRequireAuth } from '../../src/hooks/useRequireAuth'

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
          await Promise.allSettled(
            unread.map((item) => api.markNotificationAsRead(item.id))
          )
          setNotifications((current) =>
            current.map((item) => ({ ...item, is_read: true }))
          )
        }
      } catch (err: any) {
        setError(
          err?.data?.detail ||
            err?.data?.error ||
            'We could not load your notifications. Please try again.'
        )
        setLoading(false)
      }
    }

    if (ready) {
      void fetchNotifications()
    }
  }, [ready])

  return (
    <Layout>
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-widest text-indigo-600">
              Alerts
            </p>
            <h1 className="mt-2 text-2xl font-bold text-slate-900">
              Notifications
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Requests and results that need your attention.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center text-sm font-semibold text-indigo-600 hover:text-indigo-700"
          >
            ← Back to dashboard
          </Link>
        </div>

        {loading && (
          <div
            role="status"
            className="rounded-lg border border-slate-200 bg-slate-50 p-8 text-center"
          >
            <div
              aria-hidden="true"
              className="inline-flex h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600"
            />
            <p className="mt-2 text-sm text-slate-600">
              Loading notifications...
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            {error}
          </div>
        )}

        {!loading && !error && notifications.length === 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
            <p className="text-sm text-slate-600">No notifications yet.</p>
            <Link
              href="/dashboard"
              className="mt-3 inline-flex min-h-[40px] items-center text-sm font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Back to dashboard
            </Link>
          </div>
        )}

        {!loading && !error && notifications.length > 0 && (
          <div className="space-y-3">
            {notifications.map((notif) => {
              const isResult = notif.type === 'VERIFICATION_RESULT'
              return (
                <div
                  key={notif.id}
                  className="rounded-lg border border-slate-200 bg-white p-4 transition hover:border-indigo-200"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex-1">
                      <p className="font-semibold text-slate-900">
                        {notif.title}
                      </p>
                      <p className="mt-1 text-sm leading-6 text-slate-600">
                        {notif.message}
                      </p>
                      <p className="mt-2 text-xs text-slate-500">
                        {new Date(notif.created_at).toLocaleString()}
                      </p>
                    </div>
                    {notif.verification_request_id && (
                      <Link
                        href={
                          isResult
                            ? `/verification/result/${notif.verification_request_id}`
                            : `/verification/consent/${notif.verification_request_id}`
                        }
                        className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700"
                      >
                        {isResult ? 'View result' : 'Review'}
                      </Link>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </Layout>
  )
}
