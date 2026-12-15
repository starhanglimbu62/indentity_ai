export type SeoEntry = {
  title: string
  description: string
  path: string
  noindex: boolean
}

export const SITE_NAME: string
export const DEFAULT_SITE_URL: string
export const PUBLIC_ROUTES: string[]
export const PAGE_SEO: Record<string, SeoEntry>

export function normalisePath(pathname?: string): string
export function getSeo(pathname?: string): SeoEntry
export function isIndexable(pathname?: string): boolean
export function canonicalUrl(pathname: string | undefined, siteUrl?: string): string
