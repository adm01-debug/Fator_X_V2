# Project Memory

## Core
PT-BR interface, agent builder platform (Fator X). Supabase Cloud backend.
TypeScript strict: true. Zero `as any`. Prettier configured.
ESLint with no-unused-vars: warn (ignore _prefixed).
Zod schemas in src/lib/validations/. Structured logger in src/lib/logger.ts.
Audit via RPC log_audit_entry() — never direct INSERT on audit_log.
Min font size 11px (WCAG). Sidebar sections collapsible with persistence.
All colors use nexus-* design tokens (no hardcoded Tailwind colors).
All page titles in PT-BR. PageHeader uses gradient text by default.
All pages use standard spacing: p-6 sm:p-8 lg:p-10 space-y-6 max-w-[1400px] mx-auto animate-page-enter
Typography: Space Grotesk headings with negative letter-spacing, Inter body at line-height 1.6
Glass morphism on dialogs and header. Grain texture on main layout.
Security headers (CSP, X-Frame-Options, Permissions-Policy, Referrer-Policy) are HTTP headers from `vercel.json` in production and `vite.config.ts` in dev; index.html only repeats CSP and referrer as meta.
Sentry SDK ready (no-op until VITE_SENTRY_DSN set). PII scrubbing in beforeSend.
RLS persona tests in tests/rls/ — opt-in via SUPABASE_SERVICE_ROLE_KEY, run with `npm run test:rls`.

## Memories
- [Audit improvements](mem://features/audit-improvements) — All completed improvements tracking
- [Design polish v13](mem://design/design-polish-v13) — Mobile CTA, onboarding backdrop, agent card heights, workflow canvas, deep research input
- [Design polish v14](mem://design/design-polish-v14) — Chart empty states, comparison toggle, mobile header spacing
