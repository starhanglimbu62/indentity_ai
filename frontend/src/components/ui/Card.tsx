import React from 'react'
import { cx } from '../../lib/cx'

type CardProps = {
  className?: string
  children: React.ReactNode
}

export function Card({ className, children }: CardProps) {
  return <div className={cx('rounded-xl border border-line bg-surface shadow-sm', className)}>{children}</div>
}
