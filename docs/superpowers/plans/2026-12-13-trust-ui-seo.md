# Trust UI and SEO Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the customer and bank interfaces around a shared navy/blue/gold trust system, make both journeys clearer, and add complete SEO metadata with public/private indexing policy.

**Architecture:** Add semantic color tokens and IBM Plex typography, then a small in-repo component layer (`Button`, `Card`, `PageHeader`, `TextField`, `SelectField`, `StatusBadge`, `Alert`, `EmptyState`, `Spinner`, `CopyButton`). Rebuild the shell and every page on those components, add a route-aware `Seo` component plus `robots.txt`/`sitemap.xml`, and verify with Node tests, TypeScript, a production build, and the existing Django suite.

**Tech Stack:** Next.js 13.4 Pages Router, React 18, TypeScript 5, Tailwind CSS 3.4, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-13-trust-ui-seo-design.md`

## Global Constraints

- Frontend-only: no Django/API contract changes.
- No new runtime dependencies.
- Semantic tokens only in components: `primary`, `secondary`, `accent`, `canvas`, `surface`, `muted`, `line`, `success`, `warning`, `danger`, `ring`. No `indigo-*`, `emerald-*`, `purple-*`, `pink-*` classes.
- Exact tokens: navy `#0F172A`, trust blue `#1E3A8A`, gold `#A16207`, canvas `#F8FAFC`, surface `#FFFFFF`, muted `#E8ECF1`, muted foreground `#475569`, border `#E2E8F0`, success `#166534`, warning `#92400E`, danger `#B91C1C`.
- Fonts: IBM Plex Sans (400/500/600/700) for UI; IBM Plex Mono (400/500) for identifiers. Remove DM Sans and Space Grotesk.
- Gold is reserved for the primary action and small emphasis. Blue carries links, focus, and information.
- Public/indexable routes: `/` and `/bank`. Every other route is `noindex`.
- Minimum 44px interactive height at the default size; text contrast at least 4.5:1; status is never color-only.
- Keep the demo disclaimer truthful: identity providers are mocked.
- Commands: `cd frontend && ./node_modules/.bin/tsc --noEmit`; `cd frontend && node --test tests/*.mjs`; `cd frontend && npm run build`; Django suite `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test`; smoke `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python smoke-test.py`.

## Review Focus

- A long account reference must not overflow mobile cards or inputs; it wraps and has a copy control.
- An unknown, malformed, or expired reference must show a specific inline message, never a blank form or generic crash.
- Private pages must never render `index, follow` or a canonical URL that invites crawling.
- Status must remain understandable without color; every badge renders words.
- Loading and empty states must not look like errors or leave the page without a primary action.
- Keyboard-only users must be able to open the mobile menu, open request details, switch filters, and copy identifiers.

---

### Task 1: Tokens, typography, label helpers, and UI primitives

**Files:**
- Modify: `frontend/tailwind.config.js`
- Modify: `frontend/styles/globals.css`
- Modify: `frontend/pages/_document.tsx`
- Create: `frontend/src/lib/cx.ts`
- Create: `frontend/src/lib/labels.mjs`
- Create: `frontend/src/components/ui/Button.tsx`
- Create: `frontend/src/components/ui/Card.tsx`
- Create: `frontend/src/components/ui/PageHeader.tsx`
- Create: `frontend/src/components/ui/Field.tsx`
- Create: `frontend/src/components/ui/StatusBadge.tsx`
- Create: `frontend/src/components/ui/Alert.tsx`
- Create: `frontend/src/components/ui/EmptyState.tsx`
- Create: `frontend/src/components/ui/Spinner.tsx`
- Create: `frontend/src/components/ui/CopyButton.tsx`
- Create: `frontend/src/components/ui/index.ts`
- Test: `frontend/tests/labels.test.mjs`

**Interfaces:**
- Consumes: existing Tailwind/Next setup.
- Produces:
  - `cx(...values: Array<string | false | null | undefined>): string`
  - `claimLabel(claim: string): string`
  - `requestStatusLabel(status: string, audience?: "consumer" | "bank"): string`
  - `requestStatusTone(status: string): "neutral" | "info" | "success" | "warning" | "danger"`
  - `Button({ variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md"; loading?: boolean } & ButtonHTMLAttributes)`
  - `ButtonLink({ href: string; variant?; size?; className?; children })`
  - `Card({ className?: string; children: ReactNode })`
  - `PageHeader({ eyebrow?: string; title: string; description?: string; actions?: ReactNode })`
  - `TextField({ id: string; label: string; hint?: string; error?: string; required?: boolean } & InputHTMLAttributes)`
  - `SelectField({ id: string; label: string; hint?: string; error?: string; required?: boolean } & SelectHTMLAttributes)`
  - `controlClasses(invalid?: boolean): string`
  - `StatusBadge({ tone?: "neutral" | "info" | "success" | "warning" | "danger"; children: ReactNode })`
  - `Alert({ tone?: "danger" | "warning" | "info" | "success"; title?: string; children: ReactNode })`
  - `EmptyState({ title: string; description: string; children?: ReactNode })`
  - `Spinner({ className?: string })`
  - `CopyButton({ value: string; label?: string; copiedLabel?: string; className?: string })`

- [ ] **Step 1: Write the failing label tests**

Create `frontend/tests/labels.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import {
  claimLabel,
  requestStatusLabel,
  requestStatusTone,
} from "../src/lib/labels.mjs";

test("claim labels are human readable", () => {
  assert.equal(claimLabel("AGE_OVER_18"), "Over 18");
  assert.equal(claimLabel("CUSTOM_CLAIM"), "CUSTOM_CLAIM");
});

test("consumer statuses explain what to do", () => {
  assert.equal(requestStatusLabel("PENDING", "consumer"), "Needs your review");
  assert.equal(requestStatusLabel("APPROVED", "consumer"), "Consent given");
  assert.equal(requestStatusLabel("VERIFIED", "consumer"), "Verified");
  assert.equal(requestStatusLabel("DENIED", "consumer"), "Denied");
  assert.equal(requestStatusLabel("EXPIRED", "consumer"), "Expired");
});

test("bank statuses describe customer progress", () => {
  assert.equal(requestStatusLabel("PENDING", "bank"), "Awaiting customer");
  assert.equal(requestStatusLabel("APPROVED", "bank"), "Consent received");
  assert.equal(requestStatusLabel("VERIFIED", "bank"), "Verified");
  assert.equal(requestStatusLabel("DENIED", "bank"), "Declined");
  assert.equal(requestStatusLabel("EXPIRED", "bank"), "Expired");
});

test("status tones map to badge tones", () => {
  assert.equal(requestStatusTone("PENDING"), "warning");
  assert.equal(requestStatusTone("APPROVED"), "info");
  assert.equal(requestStatusTone("VERIFIED"), "success");
  assert.equal(requestStatusTone("DENIED"), "danger");
  assert.equal(requestStatusTone("EXPIRED"), "neutral");
  assert.equal(requestStatusTone("UNKNOWN"), "neutral");
});
```

- [ ] **Step 2: Run the label tests to verify they fail**

Run: `cd frontend && node --test tests/labels.test.mjs`
Expected: FAIL with `Cannot find module .../labels.mjs`.

- [ ] **Step 3: Implement `frontend/src/lib/labels.mjs`**

Use the same JSDoc style as `src/lib/bankRequestPolling.mjs`. Export the two label maps and tone map:

```js
const CONSUMER_STATUS = {
  PENDING: "Needs your review",
  APPROVED: "Consent given",
  VERIFIED: "Verified",
  DENIED: "Denied",
  EXPIRED: "Expired",
};

const BANK_STATUS = {
  PENDING: "Awaiting customer",
  APPROVED: "Consent received",
  VERIFIED: "Verified",
  DENIED: "Declined",
  EXPIRED: "Expired",
};

const STATUS_TONE = {
  PENDING: "warning",
  APPROVED: "info",
  VERIFIED: "success",
  DENIED: "danger",
  EXPIRED: "neutral",
};

export function claimLabel(claim) {
  return claim === "AGE_OVER_18" ? "Over 18" : claim;
}

export function requestStatusLabel(status, audience = "bank") {
  const map = audience === "consumer" ? CONSUMER_STATUS : BANK_STATUS;
  return map[status] ?? status;
}

export function requestStatusTone(status) {
  return STATUS_TONE[status] ?? "neutral";
}
```

- [ ] **Step 4: Run the label tests to verify they pass**

Run: `cd frontend && node --test tests/labels.test.mjs`
Expected: PASS (4 tests).

- [ ] **Step 5: Replace the theme tokens and fonts**

In `frontend/tailwind.config.js`, extend `theme` with the semantic color map and font families. Use RGB-triplet variables so opacity modifiers work:

```js
theme: {
  extend: {
    colors: {
      primary: "rgb(var(--color-primary) / <alpha-value>)",
      secondary: "rgb(var(--color-secondary) / <alpha-value>)",
      accent: "rgb(var(--color-accent) / <alpha-value>)",
      canvas: "rgb(var(--color-background) / <alpha-value>)",
      surface: "rgb(var(--color-surface) / <alpha-value>)",
      muted: {
        DEFAULT: "rgb(var(--color-muted) / <alpha-value>)",
        foreground: "rgb(var(--color-muted-foreground) / <alpha-value>)",
      },
      line: "rgb(var(--color-border) / <alpha-value>)",
      success: "rgb(var(--color-success) / <alpha-value>)",
      warning: "rgb(var(--color-warning) / <alpha-value>)",
      danger: "rgb(var(--color-danger) / <alpha-value>)",
      ring: "rgb(var(--color-ring) / <alpha-value>)",
    },
    fontFamily: {
      sans: ['"IBM Plex Sans"', "system-ui", "sans-serif"],
      mono: ['"IBM Plex Mono"', "ui-monospace", "monospace"],
    },
  },
},
```

In `frontend/styles/globals.css`, add the `:root` token block from the spec, set `body` to `bg-canvas text-primary font-sans`, keep the radial tint adjusted to trust blue (`rgba(30, 58, 138, 0.08)`), remove the DM Sans/Space Grotesk rules, keep headings in the sans family, and change the focus outline to `rgb(var(--color-ring))`.

In `frontend/pages/_document.tsx`, replace the Google Fonts URL with:

```html
<link
  href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap"
  rel="stylesheet"
/>
```

- [ ] **Step 6: Add `cx` and the UI primitives**

Implement the interfaces above. Required behavior:

- `cx` joins truthy strings with one space.
- `Button` and `ButtonLink` share `buttonClasses({ variant, size })`; primary is `bg-accent text-white hover:bg-accent/90`, secondary is `border border-line bg-surface text-primary hover:border-secondary/40 hover:text-secondary`, ghost is `text-secondary hover:bg-secondary/10`, danger is `border border-danger/30 text-danger hover:bg-danger/10`. All default sizes are `min-h-[44px]`; `sm` is `min-h-[40px]`.
- `TextField` and `SelectField` render a visible `<label htmlFor>`, hint id `${id}-hint`, error id `${id}-error`, `aria-invalid`, `aria-describedby` joined from the ids that exist, and `controlClasses` (`w-full rounded-lg border px-3 py-3 outline-none transition` plus danger or normal focus classes). Required label shows a visible `*`.
- `StatusBadge` tones: neutral `bg-muted text-muted-foreground`, info `bg-secondary/10 text-secondary`, success `bg-success/10 text-success`, warning `bg-warning/10 text-warning`, danger `bg-danger/10 text-danger`. Always renders `children`.
- `Alert` maps tones to the same soft backgrounds and adds `role="alert"` for danger/warning and `role="status"` otherwise.
- `EmptyState` is a centered `Card` with title, description, and action slot.
- `Spinner` is an `aria-hidden` bordered circle with `animate-spin`.
- `CopyButton` uses `navigator.clipboard.writeText`, sets `copied` for 2 seconds, renders `label`/`copiedLabel` (defaults "Copy"/"Copied"), and wraps the status text in `aria-live="polite"`. On failure it shows "Copy failed".
- `src/components/ui/index.ts` re-exports every component and `controlClasses`.

- [ ] **Step 7: Run TypeScript**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add frontend/tailwind.config.js frontend/styles/globals.css frontend/pages/_document.tsx frontend/src/lib/cx.ts frontend/src/lib/labels.mjs frontend/src/components/ui frontend/tests/labels.test.mjs
git commit -m "feat(ui): add trust tokens and shared components"
```

---

### Task 2: SEO layer, robots, sitemap, and brand assets

**Files:**
- Create: `frontend/src/lib/seo.mjs`
- Create: `frontend/src/components/Seo.tsx`
- Create: `frontend/pages/robots.txt.tsx`
- Create: `frontend/pages/sitemap.xml.tsx`
- Create: `frontend/public/favicon.svg`
- Create: `frontend/public/og-image.png`
- Modify: `frontend/pages/_app.tsx`
- Modify: `frontend/pages/_document.tsx`
- Modify: `frontend/.env.example`
- Test: `frontend/tests/seo.test.mjs`

**Interfaces:**
- Consumes: `SITE_NAME` and the route policy from Task 1's theme only for styling.
- Produces:
  - `SITE_NAME = "IdentityAI"`
  - `DEFAULT_SITE_URL = "http://127.0.0.1:3000"`
  - `PUBLIC_ROUTES = ["/", "/bank"]`
  - `PAGE_SEO: Record<string, { title: string; description: string; path: string; noindex: boolean }>`
  - `normalisePath(pathname?: string): string`
  - `getSeo(pathname?: string): { title; description; path; noindex }`
  - `canonicalUrl(pathname: string | undefined, siteUrl?: string): string`
  - `isIndexable(pathname?: string): boolean`
  - `Seo()` component reading `useRouter().pathname`.

- [ ] **Step 1: Write the failing SEO tests**

Create `frontend/tests/seo.test.mjs`:

```js
import assert from "node:assert/strict";
import test from "node:test";

import {
  canonicalUrl,
  getSeo,
  isIndexable,
  normalisePath,
} from "../src/lib/seo.mjs";

test("only the landing and bank portal are indexable", () => {
  assert.equal(isIndexable("/"), true);
  assert.equal(isIndexable("/bank"), true);
  assert.equal(isIndexable("/dashboard"), false);
  assert.equal(isIndexable("/verification/consent/abc"), false);
  assert.equal(isIndexable("/bank/requests/abc"), false);
  assert.equal(isIndexable("/unknown-route"), false);
});

test("private routes render noindex metadata", () => {
  assert.equal(getSeo("/login").noindex, true);
  assert.equal(getSeo("/dashboard/notifications").noindex, true);
  assert.equal(getSeo("/identity/upload").noindex, true);
  assert.equal(getSeo("/bank/login").noindex, true);
});

test("dynamic consent and result routes are classified private", () => {
  assert.equal(getSeo("/verification/consent/abc").noindex, true);
  assert.equal(getSeo("/verification/result/abc").noindex, true);
  assert.equal(getSeo("/bank/requests/abc").noindex, true);
});

test("titles match the route map", () => {
  assert.equal(getSeo("/").title, "IdentityAI — Privacy-first digital identity");
  assert.equal(getSeo("/bank").title, "Bank verification portal · IdentityAI");
  assert.equal(
    getSeo("/verification/result/abc").title,
    "Verification result · IdentityAI"
  );
});

test("canonical URLs normalise slashes", () => {
  assert.equal(canonicalUrl("/", "https://example.com/"), "https://example.com/");
  assert.equal(
    canonicalUrl("/dashboard/", "https://example.com"),
    "https://example.com/dashboard"
  );
  assert.equal(normalisePath("/requests/?tab=all"), "/requests");
});
```

- [ ] **Step 2: Run the SEO tests to verify they fail**

Run: `cd frontend && node --test tests/seo.test.mjs`
Expected: FAIL with `Cannot find module .../seo.mjs`.

- [ ] **Step 3: Implement `frontend/src/lib/seo.mjs`**

Use JSDoc. Exact entries:

| Path | Title | Description | noindex |
|---|---|---|---|
| `/` | `IdentityAI — Privacy-first digital identity` | `Prove what matters without revealing everything else. Create a reusable identity, approve each request, and share only the result a bank needs.` | false |
| `/bank` | `Bank verification portal · IdentityAI` | `Request privacy-preserving identity verification from customers. IdentityAI returns only the verified claim, never raw identity data.` | false |
| `/login` | `Log in · IdentityAI` | `Access your IdentityAI identity workspace.` | true |
| `/register` | `Create account · IdentityAI` | `Create a reusable, privacy-first digital identity with IdentityAI.` | true |
| `/dashboard` | `Dashboard · IdentityAI` | `Your identity status, account reference, requests, and credentials.` | true |
| `/dashboard/notifications` | `Notifications · IdentityAI` | `Requests and results that need your attention.` | true |
| `/credentials` | `Credentials · IdentityAI` | `Your verified credentials and their status.` | true |
| `/requests` | `Requests · IdentityAI` | `Review and manage bank verification requests.` | true |
| `/identity/upload` | `Verify identity · IdentityAI` | `Upload an identity document to create a reusable credential.` | true |
| `/verification/consent/[id]` | `Consent · IdentityAI` | `Review and approve a bank verification request.` | true |
| `/verification/result/[id]` | `Verification result · IdentityAI` | `The status of your verification request.` | true |
| `/bank/login` | `Bank sign in · IdentityAI` | `Sign in to the IdentityAI bank portal.` | true |
| `/bank/dashboard` | `Bank dashboard · IdentityAI` | `Your bank verification requests and their status.` | true |
| `/bank/request` | `New verification request · IdentityAI` | `Create a verification request from a customer account reference.` | true |
| `/bank/requests/[id]` | `Request details · IdentityAI` | `Status and details for a verification request.` | true |
| `/404` | `Page not found · IdentityAI` | `The page you requested does not exist.` | true |
| `/500` | `Something went wrong · IdentityAI` | `The page could not be loaded.` | true |

`getSeo` rules:

1. `normalisePath` strips query/hash, removes a trailing slash except for `/`, and returns `/` for empty input.
2. Exact match in `PAGE_SEO`; otherwise check these prefixes and use their entry: `/verification/consent/`, `/verification/result/`, `/bank/requests/`.
3. Unknown paths return `{ title: "Page not found · IdentityAI", description: "The page you requested does not exist.", path, noindex: true }`.
4. `canonicalUrl` trims trailing slashes from the site URL, returns `site + "/"` for root, otherwise `site + path`.

- [ ] **Step 4: Run the SEO tests to verify they pass**

Run: `cd frontend && node --test tests/seo.test.mjs`
Expected: PASS (5 tests).

- [ ] **Step 5: Add the `Seo` component and replace the global head**

Create `frontend/src/components/Seo.tsx`:

- Read `router.pathname`, `getSeo`, `canonicalUrl`, and `SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL`.
- Render `<title>`, description, `theme-color` `#0F172A`, `robots` (`index, follow` or `noindex, nofollow`), canonical only when `!noindex`, favicon link, Open Graph (`og:title`, `og:description`, `og:type=website`, `og:site_name=IdentityAI`, `og:url`, `og:image=${SITE_URL}/og-image.png`), and Twitter `summary_large_image`.
- When indexable, render JSON-LD for `Organization` (`name`, `url`) and `WebSite` (`name`, `url`) via one script tag with `dangerouslySetInnerHTML`.

In `frontend/pages/_app.tsx`, delete `PageHead`, `PAGE_TITLES`, `DEFAULT_TITLE`, and `DESCRIPTION`; render `<Seo />` inside `AuthProvider`. Keep `AuthProvider` wrapping.

- [ ] **Step 6: Add robots and sitemap routes**

Create `frontend/pages/robots.txt.tsx` and `frontend/pages/sitemap.xml.tsx` with a default null component and `getServerSideProps`. Set `Content-Type` to `text/plain` and `application/xml`, write the body, call `res.end()`, and return `{ props: {} }`.

Robots body:

```text
User-agent: *
Allow: /
Allow: /bank
Disallow: /dashboard
Disallow: /credentials
Disallow: /requests
Disallow: /identity
Disallow: /verification
Disallow: /login
Disallow: /register
Disallow: /bank/dashboard
Disallow: /bank/request
Disallow: /bank/requests
Disallow: /bank/login
Sitemap: {SITE_URL}/sitemap.xml
```

Sitemap body lists `{SITE_URL}/` with priority `1.0` and `{SITE_URL}/bank` with priority `0.8`, both `changefreq` `weekly`/`monthly` respectively.

- [ ] **Step 7: Add brand assets and the site URL env example**

Create `frontend/public/favicon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#0F172A"/>
  <path d="M32 12l16 7v11c0 11-7 18-16 22-9-4-16-11-16-22V19l16-7z" fill="#1E3A8A"/>
  <path d="M32 22v18M27 22h10M27 40h10" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round"/>
</svg>
```

Generate `frontend/public/og-image.png` at 1200×630 with the image tool using: "Minimal bank-grade Open Graph image for IdentityAI. Deep navy #0F172A background, trust blue #1E3A8A shield mark on the left, white headline 'Prove what matters. Keep the rest private.' and small subtitle 'Privacy-first identity for people and banks'. Restrained gold accent line. No people, no photos, no gradients, clean geometric sans-serif."

Add to `frontend/.env.example`:

```text
# Public origin used for canonical URLs, robots, sitemap, and social images.
NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000
```

- [ ] **Step 8: Run tests, TypeScript, and a production build**

Run: `cd frontend && node --test tests/*.mjs`
Expected: all tests pass.
Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Run: `cd frontend && npm run build`
Expected: build succeeds and lists `/robots.txt` and `/sitemap.xml`.

- [ ] **Step 9: Commit**

```bash
git add frontend/src/lib/seo.mjs frontend/src/components/Seo.tsx frontend/pages/robots.txt.tsx frontend/pages/sitemap.xml.tsx frontend/public/favicon.svg frontend/public/og-image.png frontend/pages/_app.tsx frontend/pages/_document.tsx frontend/.env.example frontend/tests/seo.test.mjs
git commit -m "feat(seo): add route metadata, robots, sitemap, and brand assets"
```

---

### Task 3: Shell, navigation, footer, and error pages

**Files:**
- Modify: `frontend/src/components/Layout.tsx`
- Modify: `frontend/src/components/NavBar.tsx`
- Create: `frontend/src/components/Footer.tsx`
- Create: `frontend/pages/404.tsx`
- Create: `frontend/pages/500.tsx`

**Interfaces:**
- Consumes: `ButtonLink`, `Card`, `EmptyState`, tokens from Task 1; `Seo` from Task 2 is global via `_app`.
- Produces: a shared `Layout` with `NavBar` and `Footer`; public `NotFoundPage` and `ServerErrorPage`.

- [ ] **Step 1: Build the footer**

`Footer` renders a top border, a two-column layout on `sm+`, and:

- Brand line: navy monogram + "IdentityAI".
- Links: Home `/`, Bank portal `/bank`, Create account `/register`.
- Statement: "Privacy-first identity verification. You approve every request."
- Demo line: "Demo build — identity providers are mocked."
- Copyright: `© {new Date().getFullYear()} IdentityAI`.

- [ ] **Step 2: Rebuild the navbar**

Use semantic classes only. Requirements:

- Brand links to `/` outside bank areas, `/bank` inside them.
- Logged-out non-bank links: Home `/`, For banks `/bank`; actions: Log in `/login`, Create account `/register` (gold primary).
- Signed-in consumer links: Dashboard `/dashboard`, Requests `/requests`, Credentials `/credentials`, Alerts `/dashboard/notifications`; action: Log out.
- Bank area signed-in links: Bank dashboard `/bank/dashboard`, New request `/bank/request`; action: Sign out (clears `bank`, `bank_access`, `bank_refresh`, `bank_api_key`, returns to `/bank/login`).
- Bank area signed-out: Bank sign in button.
- Active state uses `aria-current="page"`, `bg-secondary/10 text-secondary font-semibold`; inactive `text-muted-foreground hover:bg-muted hover:text-primary`.
- Mobile menu button keeps `aria-expanded`, `aria-controls="mobile-nav"`, accessible label, 44px target; menu links close on route change.
- Keep the existing `useAuth` and `sessionStorage` behavior.

- [ ] **Step 3: Wire the footer into the layout**

`Layout` keeps the skip link and `main` id, uses `bg-canvas`, `max-w-6xl`, and renders `<Footer />` after `main`.

- [ ] **Step 4: Add 404 and 500 pages**

`pages/404.tsx`: `Card` centered, "Page not found", explanation, `ButtonLink` to `/` (primary) and `/dashboard` (secondary), `EmptyState`-style icon. `pages/500.tsx`: "Something went wrong", "Try again" button calling `window.location.reload()`, and a home link. Both use `Layout`.

- [ ] **Step 5: Verify**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Run: `cd frontend && npm run build`
Expected: build succeeds, including `/404` and `/500`.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/Layout.tsx frontend/src/components/NavBar.tsx frontend/src/components/Footer.tsx frontend/pages/404.tsx frontend/pages/500.tsx
git commit -m "feat(ui): rebuild navigation, footer, and error pages"
```

---

### Task 4: Public landing and bank portal

**Files:**
- Modify: `frontend/pages/index.tsx`
- Modify: `frontend/pages/bank/index.tsx`

**Interfaces:**
- Consumes: `ButtonLink`, `Card`, `PageHeader`, tokens, `Footer` through `Layout`.
- Produces: indexable `/` and `/bank` pages with the spec's sections and copy.

- [ ] **Step 1: Rebuild the landing page**

Sections in order:

1. Hero: eyebrow "Privacy-first identity"; h1 "Prove what matters. Keep the rest private."; paragraph "IdentityAI gives you one reusable identity. A bank asks a yes/no question, you approve it, and it receives the answer — not your documents."; actions "Create your identity" (`/register`, primary) and "I'm a bank" (`/bank`, secondary).
2. Trust panel beside the hero: "A bank receives" with verified result, claim, timestamp, verification ID; "Never shared" with date of birth, ID number, document image, address. Use inline check/x SVG icons, no emoji.
3. How it works: "Verify once", "Approve each request", "Share only the result", each with one sentence.
4. Audience split: "For people" (reusable identity, approve every request, see what was shared) and "For banks" (request by account reference, receive a verified claim, no raw data), each with a link.
5. Trust grid: explicit consent, minimal disclosure, cryptographic binding, immutable consent record.
6. CTA band with "Create your identity" and "Open bank portal".
7. Demo disclaimer text.

- [ ] **Step 2: Rebuild the bank portal**

Sections:

1. Bank hero: eyebrow "For banks"; h1 "Verify customers without collecting their data."; paragraph "Request a claim from a customer's account reference. They approve it, and you receive only the verified result."; actions "Sign in to bank portal" (`/bank/login`, primary) and "I'm a customer" (`/`, secondary).
2. Four-step flow: customer shares account reference; bank creates request; customer reviews and consents; bank receives the claim result.
3. Security grid: bank-scoped API keys, server-to-server access, no raw identity data, explicit consent.
4. CTA band.
5. Demo disclaimer.

- [ ] **Step 3: Verify**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Run: `cd frontend && npm run build`
Expected: build succeeds.
Manual: at 375px and 1440px, the hero text, trust panel, and CTAs do not overflow and links point to the correct routes.

- [ ] **Step 4: Commit**

```bash
git add frontend/pages/index.tsx frontend/pages/bank/index.tsx
git commit -m "feat(ui): redesign landing and bank portal"
```

---

### Task 5: Authentication pages

**Files:**
- Modify: `frontend/pages/login.tsx`
- Modify: `frontend/pages/register.tsx`
- Modify: `frontend/pages/bank/login.tsx`

**Interfaces:**
- Consumes: `Card`, `PageHeader`, `TextField`, `Button`, `Alert`, `ButtonLink`.
- Produces: auth forms with preserved submit behavior and shared styling.

- [ ] **Step 1: Rebuild the customer login**

Use `Card`, `PageHeader`, `TextField` (id `login-identifier`, label "Username or email", `autoComplete="username"`), `TextField` (id `login-password`, type password, `autoComplete="current-password"`), `Alert tone="danger"` for errors, and `Button` with loading label. Keep the `next` query redirect and token handling. Add a secondary link to `/register` and a bank link to `/bank/login`.

- [ ] **Step 2: Rebuild registration**

Keep `validateForm`, `getApiErrorMessage`, and submit logic unchanged. Replace markup only:

- `PageHeader` with "Create your account" and helper text.
- `Alert tone="danger"` for `errors.general`.
- Two-column grid on `sm+`: left legal name, username, email, phone; right password and confirm password, with the legal-name hint under the field.
- Use `TextField` for every field, preserving `autoComplete`, placeholders, disabled state, and field errors.
- `Button` "Create account" with loading text.
- Footer link to `/login` and a bank link to `/bank/login`.

- [ ] **Step 3: Rebuild bank login**

Use the same components, ids `bank-email` and `bank-password`, keep `autoComplete`, sessionStorage keys, and redirect. Add a "I'm a customer" link to `/`.

- [ ] **Step 4: Verify**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Manual: submit an invalid login and confirm the inline error appears; tab through every field and confirm visible focus; at 375px the fields and buttons fit.

- [ ] **Step 5: Commit**

```bash
git add frontend/pages/login.tsx frontend/pages/register.tsx frontend/pages/bank/login.tsx
git commit -m "feat(ui): restyle authentication pages"
```

---

### Task 6: Customer dashboard, requests, and credentials

**Files:**
- Modify: `frontend/pages/dashboard/index.tsx`
- Modify: `frontend/pages/requests.tsx`
- Modify: `frontend/pages/credentials.tsx`

**Interfaces:**
- Consumes: `Card`, `PageHeader`, `Button`, `ButtonLink`, `StatusBadge`, `Alert`, `EmptyState`, `CopyButton`, `Spinner`, `claimLabel`, `requestStatusLabel`, `requestStatusTone`.
- Produces: the core consumer screens.

- [ ] **Step 1: Rebuild the dashboard**

Keep the existing data loading (`getNotifications`, `getVerificationRequests`, `getCredentials`, `getAccountProfile`) and `useRequireAuth`. Replace the layout with:

- `PageHeader` "Your identity workspace" with an identity-status `StatusBadge` (`Verified` success / `Not verified` warning).
- Account reference `Card`: heading "Your account reference", explanation "Share this reference with a bank so it can request your verification. It does not reveal your name, email, or identity data.", monospace value with `break-all`, and `CopyButton`.
- Next-step `Card`: if no credential, "Verify your identity" with upload link; else if pending requests, "N requests need your review" with requests link; else "You're all caught up" with a requests link.
- Three summary cards: requests waiting, credentials active, unread alerts, each with a link.
- Error state as `Alert tone="danger"` with a refresh action; loading as `Spinner` plus text.

Remove the duplicated quick-action array and old hero section.

- [ ] **Step 2: Rebuild requests with filters**

Add `type Filter = "all" | "needs-review" | "in-progress" | "history"`. Render four filter buttons with `aria-pressed`; filter `pending`, `inProgress`, and `history` accordingly. Use `requestStatusLabel(status, "consumer")`, `requestStatusTone`, `StatusBadge`, and `claimLabel`. Keep the details disclosure (claim and request ID) and the existing action links. Use `EmptyState` when there are no requests and a filtered empty message when a filter matches nothing.

- [ ] **Step 3: Rebuild credentials**

Keep the existing fetch. Use `PageHeader`, `EmptyState` with upload action, and credential `Card`s with `StatusBadge` (`ACTIVE` success, otherwise neutral), issuer, issued/expiry dates, `CopyButton` for the credential ID, and the line "This credential proves a verified claim without exposing your source document." Loading and error states use `Spinner` and `Alert`.

- [ ] **Step 4: Verify**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Manual: with no credentials, the dashboard shows the verify step and the account reference; with a pending request, the review link is primary; request filters show the correct groups; a long UUID wraps and copies.

- [ ] **Step 5: Commit**

```bash
git add frontend/pages/dashboard/index.tsx frontend/pages/requests.tsx frontend/pages/credentials.tsx
git commit -m "feat(ui): rebuild customer dashboard, requests, and credentials"
```

---

### Task 7: Upload, consent, result, and notifications

**Files:**
- Modify: `frontend/pages/identity/upload.tsx`
- Modify: `frontend/pages/verification/consent/[id].tsx`
- Modify: `frontend/pages/verification/result/[id].tsx`
- Modify: `frontend/pages/dashboard/notifications.tsx`

**Interfaces:**
- Consumes: all Task 1 primitives, `claimLabel`, `requestStatusLabel`, `requestStatusTone`.
- Produces: the verification journey and notification screen.

- [ ] **Step 1: Rebuild upload**

Keep `validateClientFile`, drag/drop, file selection, upload call, and three-step state. Replace markup with `PageHeader`, a `Card`, the step indicator using tokens, a drag area with `border-dashed border-line` and `bg-canvas`, selected-file row, `Alert tone="danger"` for errors, and `Button` for submit. Keep accepted formats and 10MB copy. Success panel uses success tokens and `ButtonLink` to credentials and dashboard.

- [ ] **Step 2: Rebuild consent**

Keep fetch, `submit(approved)`, redirect, and state logic. Use `PageHeader` "Review this request", `Card` for bank/claim, an info `Alert` or panel for "Only the result is shared" with the exact never-shared list, and an `Alert tone="success"` for success. Actions use `Button` primary "Approve and verify" and secondary "Deny". Keep the already-approved, verified, and no-longer-pending states with appropriate actions.

- [ ] **Step 3: Rebuild result**

Keep `fetchVerify`, `runProof`, auto-prove, and refs. Use `PageHeader` with the status label, a status timeline (Requested → Consented → Verified) using tokens, state panels for PENDING/APPROVED/VERIFIED/DENIED/EXPIRED, `Alert` for errors, and `CopyButton` for the verification ID when verified. Keep the retry action when proof generation fails.

- [ ] **Step 4: Rebuild notifications**

Keep fetch and mark-read behavior. Use `PageHeader`, unread dot plus accessible text, `Card` items with title, message, timestamp, and one action. Empty state is `EmptyState` linking to the dashboard; loading uses `Spinner`; error uses `Alert`.

- [ ] **Step 5: Verify**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Manual: upload a supported file and confirm the success panel; open a pending request and approve; confirm the result page moves through "Creating your proof" to "Verified"; notifications mark read on open.

- [ ] **Step 6: Commit**

```bash
git add frontend/pages/identity/upload.tsx frontend/pages/verification/consent/[id].tsx frontend/pages/verification/result/[id].tsx frontend/pages/dashboard/notifications.tsx
git commit -m "feat(ui): rebuild verification and notification screens"
```

---

### Task 8: Bank dashboard, request form, and request detail

**Files:**
- Modify: `frontend/pages/bank/dashboard.tsx`
- Modify: `frontend/pages/bank/request.tsx`
- Modify: `frontend/pages/bank/requests/[id].tsx`

**Interfaces:**
- Consumes: all Task 1 primitives, `claimLabel`, `requestStatusLabel(status, "bank")`, `requestStatusTone`, polling helper.
- Produces: the bank operator screens.

- [ ] **Step 1: Rebuild the bank dashboard**

Keep session checks, fetch, refresh, and logout. Use `PageHeader` with the bank name, actions "New request" (primary), "Refresh", "Sign out". Add four summary cards: total, awaiting customer, consent received, verified. Use the existing table on `sm+` and cards below `sm`, with `claimLabel`, `requestStatusLabel(..., "bank")`, `StatusBadge`, date, and a "View request" action. Use `EmptyState` when there are no requests.

- [ ] **Step 2: Rebuild the bank request form**

Rename `selectedUserId` to `accountReference`. Add:

```ts
const ACCOUNT_REFERENCE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
```

On submit, if the value is empty show "Enter the customer account reference."; if it does not match the pattern show "Account references look like xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx." Keep the existing API call with `{ account_reference, claim }`. Use `TextField` (id `account-reference`, label "Customer account reference", hint "The customer copies this from their dashboard. It does not reveal their name or email."), `SelectField` for the claim, `Alert tone="danger"` for errors, and `Button` with loading state. Update the page subtitle to explain the enrollment source.

- [ ] **Step 3: Rebuild request detail**

Keep fetch, polling, and refresh. Use `PageHeader` "Request details", a status banner with `StatusBadge`, a three-step timeline (Requested → Consent → Verified), panels for VERIFIED/DENIED/PENDING/APPROVED, a details `Card` with created/verified timestamps, `CopyButton` for the request ID, and "Refresh status"/"Back to dashboard" actions. All status words use the bank labels.

- [ ] **Step 4: Verify**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Manual: submit an empty reference and see the specific error; submit a malformed reference and see the shape hint; create a request with a valid reference; confirm the detail page shows "Awaiting customer" and refreshes.

- [ ] **Step 5: Commit**

```bash
git add frontend/pages/bank/dashboard.tsx frontend/pages/bank/request.tsx frontend/pages/bank/requests/[id].tsx
git commit -m "feat(ui): rebuild bank operator screens"
```

---

### Task 9: Final verification and documentation

**Files:**
- Modify: `README.md` (frontend notes only, if needed)

**Interfaces:**
- Consumes: all prior tasks.
- Produces: a verified, clean branch with no stale palette or SEO references.

- [ ] **Step 1: Run the frontend checks**

Run: `cd frontend && ./node_modules/.bin/tsc --noEmit`
Expected: no errors.
Run: `cd frontend && node --test tests/*.mjs`
Expected: all tests pass.
Run: `cd frontend && npm run build`
Expected: production build succeeds.

- [ ] **Step 2: Check for stale styling and SEO references**

Run: `cd frontend && grep -rn "indigo-\|emerald-\|purple-\|pink-\|DM Sans\|Space Grotesk\|PAGE_TITLES" pages src styles tailwind.config.js`
Expected: no results.
Run: `cd frontend && grep -rn "noindex" src pages`
Expected: the SEO component and route policy are present.

- [ ] **Step 3: Run the backend regression checks**

Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python manage.py test`
Expected: all tests pass.
Run: `DJANGO_SECRET_KEY=test DEBUG=True env/bin/python smoke-test.py`
Expected: 33/33 checks pass.

- [ ] **Step 4: Manual browser pass**

At 375px, 768px, 1024px, and 1440px, inspect `/`, `/bank`, `/register`, `/dashboard`, `/requests`, `/credentials`, `/identity/upload`, `/bank/login`, `/bank/dashboard`, and `/bank/request`. Confirm: no horizontal scroll, visible focus, readable contrast, working mobile menu, account reference copy, request filters, and a specific error for an empty reference.

- [ ] **Step 5: Confirm the working tree is clean and commit documentation**

Run: `git status --short`
Expected: no output after any README update is committed.

If `README.md` mentions the old palette or omits `NEXT_PUBLIC_SITE_URL`, update that section and commit:

```bash
git add README.md
git commit -m "docs: describe trust UI and site URL configuration"
```
