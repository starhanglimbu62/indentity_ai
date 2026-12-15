import React from 'react'
import { cx } from '../../lib/cx'

type Tone = 'danger' | 'warning' | 'info' | 'success'

const tones: Record<Tone, string> = {
  danger: 'border-danger/20 bg-danger/5 text-danger',
  warning: 'border-warning/20 bg-warning/5 text-warning',
  info: 'border-secondary/20 bg-secondary/5 text-secondary',
  success: 'border-success/20 bg-success/5 text-success',
}

export function Alert({
  tone = 'info',
  title,
  children,
  className,
  role,
}: {
  tone?: Tone
  title?: string
  children: React.ReactNode
  className?: string
  role?: 'alert' | 'status'
}) {
  const resolvedRole = role ?? (tone === 'danger' || tone === 'warning' ? 'alert' : 'status')
  return (
    <div role={resolvedRole} className={cx('rounded-lg border px-4 py-3 text-sm', tones[tone], className)}>
      {title && <p className="font-semibold">{title}</p>}
      <div className={title ? 'mt-1' : undefined}>{children}</div>
    </div>
  )
}
