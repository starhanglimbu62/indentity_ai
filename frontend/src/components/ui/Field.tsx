import React from 'react'
import { cx } from '../../lib/cx'

export function controlClasses(invalid = false): string {
  return cx(
    'w-full min-h-[44px] rounded-lg border bg-surface px-3 py-2 text-sm text-primary placeholder:text-muted-foreground/80 shadow-sm transition',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas',
    'disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground',
    invalid ? 'border-danger' : 'border-line hover:border-secondary/40'
  )
}

type FieldProps = {
  id: string
  label: string
  hint?: string
  error?: string
  required?: boolean
  children: React.ReactNode
}

export function Field({ id, label, hint, error, required, children }: FieldProps) {
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-primary">
        {label}
        {required && <span className="ml-1 text-danger">*</span>}
      </label>
      <div className="mt-1.5">{React.isValidElement(children) ? React.cloneElement(children as React.ReactElement<any>, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, required }) : children}</div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={hintId} className="mt-1.5 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  )
}

type TextFieldProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'id'> & {
  id: string
  label: string
  hint?: string
  error?: string
}

export function TextField({ id, label, hint, error, required, className, ...props }: TextFieldProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required}>
      <input className={cx(controlClasses(!!error), className)} {...props} />
    </Field>
  )
}

type SelectFieldProps = Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'id'> & {
  id: string
  label: string
  hint?: string
  error?: string
  children: React.ReactNode
}

export function SelectField({ id, label, hint, error, required, className, children, ...props }: SelectFieldProps) {
  return (
    <Field id={id} label={label} hint={hint} error={error} required={required}>
      <select className={cx(controlClasses(!!error), className)} {...props}>
        {children}
      </select>
    </Field>
  )
}
