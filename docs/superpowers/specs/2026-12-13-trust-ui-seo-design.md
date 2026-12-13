# Trust-Grade UI and SEO Design

**Status:** Approved
**Date:** 2026-12-13
**Scope:** Redesign the customer and bank interfaces around a shared trust design system, improve task clarity in both flows, and add a complete SEO foundation.

## Intent

The product currently uses an indigo-purple consumer-AI palette, ad-hoc page styling, and a single global SEO title/description for every route. Both audiences — people proving identity and bank operators requesting verification — need an interface that reads as credible financial infrastructure, and the public pages need real metadata while signed-in pages stay out of search.

This redesign replaces the visual language, introduces shared components, improves the clarity of both journeys, and makes public/private indexing explicit.

## Goals

- Move to a bank-grade palette: deep navy, trust blue, restrained gold, near-white surfaces.
- Define one semantic token layer and use it everywhere; no raw palette drift.
- Introduce shared UI primitives so pages share spacing, states, and interaction behavior.
- Make the customer journey obvious: verify, understand a request, approve, see the result, find the account reference.
- Make the bank journey obvious: sign in, create a request from an account reference, read status, copy identifiers.
- Fix misleading copy (for example, the bank form still says "select a user").
- Add per-page metadata, canonical URLs, Open Graph/Twitter tags, JSON-LD, `robots.txt`, `sitemap.xml`, `noindex` for private routes, and favicon/OG assets.
- Keep accessibility at or above current behavior: visible focus, 4.5:1 text contrast, 44px targets, reduced motion, sequential headings.
- Keep the change frontend-only and dependency-free.

## Non-goals

- New product features or API contracts.
- An invitation/enrollment system.
- A component library or new runtime dependencies.
- Dark mode, internationalization, a blog, or a CMS.
- Claiming production-grade identity assurance; mock providers remain a demo limitation.

## Anti-goals

- A playful or crypto-neon look.
- Purple/pink gradients or "AI" visual tropes.
- Indexing authenticated screens or exposing account references to crawlers.
- Color-only status communication.
- Rewriting page behavior or API calls that already work.

## Constraints

- Next.js 13.4 Pages Router, React 18, Tailwind 3.4, TypeScript 5.
- No backend changes; all API endpoints and auth flows stay as shipped.
- `NEXT_PUBLIC_SITE_URL` supplies the canonical origin; development defaults must still work.
- Existing polling and request behavior must keep working.
- The demo disclaimer must remain truthful about mocked identity providers.

## Approaches

### A. Shared trust design system applied everywhere (chosen)

Define semantic tokens, build a small component set, and restyle both flows and the public pages. Add a route-aware SEO layer.

- Coherent result; theme, usability, and SEO share the same components.
- Largest diff, but every page is touched once.

### B. Palette swap plus targeted fixes

Change colors and labels and add metadata, leaving layouts alone.

- Faster, but inconsistent legacy components remain and the product would not fully read as a bank interface.

### C. Adopt shadcn/ui and rebuild

Strong accessible primitives, but new tooling, a large rewrite, and duplication of what a small in-repo system covers.

Approach A was selected.

## Design

### 1. Tokens and typography

Store semantic colors as RGB triplets in `:root` so Tailwind can apply opacity:

```css
:root {
  --color-primary: 15 23 42;        /* navy #0F172A */
  --color-secondary: 30 58 138;     /* trust blue #1E3A8A */
  --color-accent: 161 98 7;         /* gold #A16207 */
  --color-background: 248 250 252;  /* #F8FAFC */
  --color-surface: 255 255 255;
  --color-muted: 232 236 241;
  --color-muted-foreground: 71 85 105;
  --color-border: 226 232 240;
  --color-success: 22 101 52;
  --color-warning: 146 64 14;
  --color-danger: 185 28 28;
  --color-ring: 30 58 138;
}
```

Tailwind maps them as `primary`, `secondary`, `accent`, `canvas`, `surface`, `muted`, `muted-foreground`, `line`, `success`, `warning`, `danger`, `ring`, each using `rgb(var(--color-*) / <alpha-value>)`. Components use semantic classes such as `bg-primary`, `text-muted-foreground`, `border-line`, `bg-accent`, not raw slate/indigo/emerald classes.

Typography:

- Body and headings: IBM Plex Sans (400/500/600/700).
- Identifiers: IBM Plex Mono (400/500), applied with `font-mono` and tabular numerals.
- Base text 16px, line-height 1.5; body copy 14–16px; headings keep a clear h1→h2→h3 order.
- Remove DM Sans and Space Grotesk from `_document.tsx`.

Gold is reserved for the primary action on a page and small emphasis. Blue is for links, focus, and informational states. Navy anchors headers and high-emphasis surfaces.

### 2. Shared components

Create `frontend/src/components/ui/`:

- `Button` and `ButtonLink`: variants `primary` (gold), `secondary` (navy outline), `ghost`, `danger`; sizes `sm`/`md`; disabled and loading states; minimum 44px height at `md`.
- `Card`: surface, border, radius, padding; optional header/footer.
- `PageHeader`: eyebrow, title, description, optional actions; one `h1` per page.
- `Field`: label, hint, error, required marker, and consistent input/select classes; wires `htmlFor`, `aria-describedby`, and `aria-invalid`.
- `StatusBadge`: tones `neutral`, `info`, `success`, `warning`, `danger`; always renders text.
- `Alert`: tones matching status, with optional action; `role="alert"` for errors, `role="status"` for progress.
- `EmptyState`: icon slot, title, description, primary and secondary actions.
- `Spinner`: accessible with `aria-hidden` plus adjacent text.
- `CopyButton`: copies a value, announces "Copied" with `aria-live`.

A shared `claimLabel` and `statusLabel` helper turns `AGE_OVER_18`/`PENDING` into "Over 18" and "Awaiting customer".

### 3. Navigation and footer

- `NavBar`: brand mark, route-appropriate links, active state with underline and color, mobile disclosure menu, and auth-aware actions.
  - Logged out, non-bank: Home, For banks, Log in, Create account.
  - Signed in: Dashboard, Requests, Credentials, Alerts, Log out.
  - Bank area: Bank dashboard, New request, Sign out; signed-out bank area links to bank login.
- `Footer`: product links (Home, Bank portal), a short privacy statement, a demo-status line ("Demo build — identity providers are mocked"), and the current year.
- Brand mark: simple navy square with a white "I" monogram plus wordmark; reuse on favicon.

### 4. Page-level design

**Landing `/`** — public and indexable:

1. Hero: "Prove what matters. Keep the rest private." Dual path: "Create your identity" and "I'm a bank". A trust panel shows what a bank receives versus what it never sees.
2. How it works: verify once → approve each request → share a minimal result.
3. Two-column audience section: for people and for banks.
4. Trust section: explicit consent, minimal disclosure, cryptographic proof binding, immutable consent record.
5. CTA band and footer.

**Bank portal `/bank`** — public and indexable:

1. Bank hero with "Sign in to bank portal" and "I'm a customer".
2. How bank verification works: customer shares account reference → bank creates request → customer consents → bank receives only the claim result.
3. Security section: bank-scoped API keys, server-side access, no raw identity data.
4. CTA and footer.

**Auth `/login`, `/register`, `/bank/login`** — private and `noindex`:

- Consistent card layout with a short trust panel.
- Proper `Field` markup with ids, hints, and inline errors.
- Register groups personal and security fields in two columns on wide screens.
- Cross-links between customer and bank sign-in.

**Customer dashboard `/dashboard`**:

- Greeting and identity status.
- Account reference card with explanation, monospace value, and copy control.
- One primary next step (verify identity, review request, or finish verification).
- Request summary, credential summary, and recent alerts as consistent cards; no duplicate quick-action block.

**Requests `/requests`**:

- Filter chips: All, Needs review, In progress, History.
- Consistent request cards with bank name, friendly claim label, status badge, date, and one primary action.
- Details disclosure keeps claim and request ID.

**Credentials `/credentials`**:

- Credential cards with status badge, issuer, issued/expiry dates, copyable ID, and a plain-language "what this means" line.
- Empty state with upload action.

**Upload `/identity/upload`**:

- Keep the three-step indicator; restyle.
- Clear accepted formats/size, drag-and-drop area, selected-file row, inline errors, privacy note.
- Success panel with credential and dashboard actions.

**Consent `/verification/consent/[id]`**:

- Bank, claim, and "what is shared / never shared" panels.
- Approve (primary), Deny (secondary), and back link; explicit disabled/loading states.

**Result `/verification/result/[id]`**:

- Status headline, timeline, and a state-specific panel for PENDING, APPROVED, VERIFIED, DENIED, EXPIRED.
- Copyable verification ID when verified; retry action when proof generation fails.

**Notifications `/dashboard/notifications`**:

- Unread indicator, consistent cards, one action per notification, empty state.

**Bank dashboard `/bank/dashboard`**:

- Bank name, primary "New request", refresh, sign out.
- Summary counts by status.
- Responsive table on desktop and cards on mobile, with friendly status labels.

**Bank request `/bank/request`**:

- Explain that the customer supplies an account reference from their dashboard.
- Input labeled "Customer account reference", UUID-shaped placeholder, helper text, client-side non-empty and shape check, server errors shown inline.
- Claim selector with a human description.

**Bank request detail `/bank/requests/[id]`**:

- Status banner and timeline, claim, created/verified timestamps, copyable ID, refresh control, and back link.

**404 / 500**:

- `pages/404.tsx` and `pages/500.tsx` with brand styling, helpful links, and `noindex`.

### 5. SEO layer

Create `frontend/src/lib/seo.mjs` plus `seo.d.ts` and `frontend/src/components/Seo.tsx`.

Route policy:

- **Public and indexable:** `/`, `/bank`.
- **Private and `noindex`:** `/login`, `/register`, `/dashboard`, `/dashboard/notifications`, `/credentials`, `/requests`, `/identity/upload`, `/verification/consent/[id]`, `/verification/result/[id]`, `/bank/login`, `/bank/dashboard`, `/bank/request`, `/bank/requests/[id]`, `/404`, `/500`.

Each route entry has `title`, `description`, `path`, and `noindex`. `Seo` renders:

- `<title>` and `<meta name="description">`.
- `<link rel="canonical">` for indexable routes using `NEXT_PUBLIC_SITE_URL` (default `http://127.0.0.1:3000`).
- `<meta name="robots" content="noindex, nofollow">` for private routes; otherwise `index, follow`.
- Open Graph: `og:title`, `og:description`, `og:type`, `og:site_name`, `og:url`, `og:image`.
- Twitter: `summary_large_image`.
- `theme-color` navy.
- JSON-LD `Organization` and `WebSite` on public pages.

Static/route-generated files:

- `pages/robots.txt.tsx` allows `/` and `/bank`, disallows private prefixes, and points to the sitemap.
- `pages/sitemap.xml.tsx` lists `/` and `/bank` using `NEXT_PUBLIC_SITE_URL`.
- `public/favicon.svg` and `public/og-image.png` (1200×630) with the navy/blue brand.

Private pages remain reachable by direct navigation; they are only excluded from indexing.

### 6. Copy changes

- Bank form validation: "Enter the customer account reference" instead of "select a user".
- Bank form helper: reference comes from the customer's dashboard, looks like `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`.
- Human labels: `AGE_OVER_18` → "Over 18"; statuses → "Awaiting customer", "Consent received", "Verified", "Declined", "Expired".
- Demo disclaimer remains in the footer and on the landing page.

### 7. Accessibility

- Body text at least 4.5:1; gold only on navy/white combinations that pass.
- Focus ring uses trust blue with 2px offset.
- All icon-only buttons have accessible labels; decorative SVG is `aria-hidden`.
- Copy feedback announced; loading and error states announced.
- No color-only status; badges include words.
- Keyboard: mobile menu, details disclosure, filters, and dialogs (none new) remain operable.
- Reduced-motion rules retained.

## Testing

- `frontend/tests/seo.test.mjs`: public routes are indexable, private routes are `noindex`, canonical URLs normalize correctly, and unknown routes default to `noindex`.
- `frontend/tests/bankRequestPolling.test.mjs` continues to pass.
- `./node_modules/.bin/tsc --noEmit` passes.
- `npm run build` succeeds, including `robots.txt` and `sitemap.xml` routes.
- Manual smoke in the browser at 375px, 768px, 1024px, and 1440px for landing, register, dashboard, requests, upload, bank login, bank dashboard, and bank request.
- Django suite and the existing smoke test remain unaffected; run the frontend checks and one end-to-end pass.

## Rollout

- Add `NEXT_PUBLIC_SITE_URL` to `frontend/.env.example` with the local default.
- Ship as a single frontend change; no migration or API change.
- Update README frontend notes if it describes the old palette or lacks the env var.

## Decisions made as builder calls

- IBM Plex Sans for all UI text and IBM Plex Mono for identifiers.
- Gold is the primary CTA; trust blue carries links, focus, and information.
- Public indexing is limited to `/` and `/bank`; every signed-in or auth route is `noindex`.
- No dark mode or component library.
- Keep page behavior and API calls intact; this is a visual, structural, and metadata change.
- Add a truthful demo-status line rather than implying production identity assurance.
