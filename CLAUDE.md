# CLAUDE.md — AI Assistant Guide

This file tells AI assistants everything they need to know to work in this codebase without asking redundant questions.

---

## Stack (quick reference)

| Concern | Technology |
|---|---|
| Framework | Vite + React 19 + TypeScript (strict) |
| Styling | Tailwind CSS + awake-ui |
| Editor | Tiptap v3 |
| Local DB | Dexie.js (IndexedDB) |
| Routing | React Router v7 |
| Cache/Query | TanStack Query |
| Global State | Zustand (theme and palette) |
| i18n | react-i18next — PT · EN · ES · IT |
| PWA | vite-plugin-pwa |
| Compression | fflate — installed but unused (leftover from the removed BYOS backup) |
| Backup | BYOS (Google Drive / OneDrive / GitHub Gist) was removed — Cloudflare D1 is the only cloud copy |
| Cloud DB | Cloudflare D1 (SQLite serverless) — full cloud backup for ALL writings |
| AI | Cloudflare Workers AI — Llama 4 Scout 17B (creative commands, content classification and writing review) |
| API | GraphQL (graphql-yoga) + REST (Hono) — via `writerclub-api` |
| Tests | Vitest + Testing Library (jsdom) |
| Quality gates | ESLint (+ jsx-a11y, i18next) · husky + lint-staged pre-commit · `scripts/check-i18n.mjs` |
| Deploy | Cloudflare Pages |

---

## Mandatory Architecture

```
UI (components)   → renders only, no business logic
      ↓
Hooks             → orchestrates state and side effects
      ↓
Services          → business logic and transformations
      ↓
DB (Dexie / CF Worker) → data access
```

**Rules:**
- Components receive props and render — nothing else.
- Hooks call services and return state/handlers.
- Services contain all business logic and never import React.
- DB layer (Dexie) is accessed only through services.
- No repository pattern — services talk directly to Dexie.

---

## TypeScript

- **Strict mode** is on. No `any`. No type assertions without a comment explaining why.
- Path alias: `@/` → `src/`
- One interface/type per file in `src/types/<module>.ts`
- Discriminated unions for variants (e.g. `BackupProvider` name field)

### Key types

```ts
// Writing (IndexedDB)
interface Writing {
  id: string               // UUID
  title: string
  content: string          // Tiptap JSON as string
  categoryId: string
  categoryName: string     // denormalized for public sync
  folderId?: string
  slug: string             // generated from title
  isPublic: boolean
  authorId: string
  contentWarnings: string[] // AI-classified content tags
  createdAt: Date
  updatedAt: Date
}

// BackupProvider interface (legacy — BYOS was removed; kept in src/types/backup.ts)
interface BackupProvider {
  name: BackupProviderName // 'google-drive' | 'onedrive'
  label: string
  isAuthenticated(): boolean
  authenticate(): Promise<void>
  upload(data: Uint8Array, filename: string): Promise<void>
  download(filename: string): Promise<Uint8Array | null>
  getMetadata(filename: string): Promise<{ lastModified: Date } | null>
}
```

---

## Code Rules

1. **Dumb components** — receive props, render only. No `useEffect` for data fetching inside components.
2. **Hooks** — file name matches `use<Feature>.ts`. Always return a plain object `{ ... }`.
3. **Services** — pure functions, no React imports. `async` functions return typed results.
4. **No prop drilling** — use Zustand or React Context for state shared across 2+ levels.
5. **Offline-first** — IndexedDB (Dexie) is always the source of truth. Cloudflare D1 is the cloud backup for ALL writings (public and private), synced via the API.
6. **i18n** — never hardcode user-facing strings. Use `useTranslation()` hook and keys from `src/locales/`.
7. **Slugify** — always use `src/utils/slugify.ts` to generate slugs (never inline).
8. **Sync** — there is no client-side backup job or debounce; `useSyncBackup` only restores writings from D1 when the app opens.

---

## i18n Rules

- Locale files: `src/locales/{pt,en,es,it}.json`
- Default language: `pt`
- Key format: `snake_case` grouped by feature, e.g. `editor.toolbar.bold`
- When adding a new string, add the key to **all 4 locale files**. `scripts/check-i18n.mjs` fails the commit if any locale has a key the others do not, or if a literal `t('a.b')` in `src/` has no matching key in `en.json` (plural forms `_one`/`_other` are accepted).
- No literal text inside JSX: the ESLint rule `i18next/no-literal-string` (mode `jsx-text-only`) reports it as an error. Symbols/emoji-only text, numbers, punctuation, `CONSTANTS` and the `writerclub.app/@` URL are exempt, and so are test files and `src/routes/privacy/` (legal text, intentionally static and bilingual).
- Known gap: the SEO strings set in `PublicWritingPage` / `PublicProfilePage` and the `PrivacyPage` text are static, not i18n keys.

---

## DB Schema

### IndexedDB (Dexie) — local source of truth

```
writings       id, title, content, categoryId, categoryName, folderId, slug, isPublic, authorId, contentWarnings, createdAt, updatedAt
folders        id, name, authorId, isPublic, createdAt, updatedAt
categories     id, name, authorId, createdAt, updatedAt
profile        id, username, displayName, bio, avatarUrl, backupProvider, createdAt, updatedAt
```

### Cloudflare D1 — cloud backup (all writings, public and private)

`writerclub-api/src/db/schema.sql` is the source of truth. D1 has four tables: `profiles`, `writings`, `follows` and `likes`. The `writings` table:

```sql
CREATE TABLE writings (
  id            TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  author_id     TEXT NOT NULL REFERENCES profiles(auth_id),
  local_id      TEXT NOT NULL,            -- the Dexie id; the frontend always talks to the API with it
  title         TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  content       TEXT NOT NULL,
  excerpt       TEXT,
  category_name TEXT,
  is_public     INTEGER NOT NULL DEFAULT 1,
  published_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(author_id, local_id)
);
-- content_warnings TEXT DEFAULT '[]' is added by an ALTER TABLE at the end of schema.sql
```

`content_warnings` is stored as a JSON string — parse with `JSON.parse()` on the frontend before use.

Category is **denormalized** as `category_name` string — no FK join needed.

**What D1 holds and what it does not** (from reading the code on 2026-12-08, not tested end to end):
- Saving a writing upserts it into D1 (`upsertWritingToAPI` → `POST /writings`), private ones included (`is_public = 0`).
- Folders and category ids exist only in Dexie. A restore from D1 brings back title, content, category name and visibility, but not the folder (`folderId` is set to `undefined`).
- The sync runs in the background with errors swallowed (`.catch(() => {})`) and nothing retries, so a failed call leaves the writing only in Dexie.
- `deleteWriting` removes the writing from Dexie only; the D1 row is not deleted. A deleted writing can therefore stay in D1 (and stay public, if it was) and `useSyncBackup` can restore it on the next app open. Only "unpublish" calls `DELETE /writings/:localId`.

---

## Routes

| Route | Protection | Notes |
|---|---|---|
| `/login` | Public | Google OAuth + email/password (Microsoft: coming soon) |
| `/` | Protected | Home — writings list |
| `/writings/new` | Protected | Mobile: full page; Desktop: modal |
| `/writings/:id` | Protected | View / edit |
| `/folders/:id` | Protected | Writings inside a folder |
| `/profile` | Protected | Settings + backup + categories |
| `/u/:username` | Public | Public profile |
| `/u/:username/:slug` | Public | Individual public text |

---

## Backup & Sync

BYOS (Bring Your Own Storage) was **removed**: there is no Google Drive, OneDrive or GitHub Gist backup anymore. Cloudflare D1 (through `writerclub-api`) is the only cloud copy.

- **Auth:** Google OAuth (GSI token client) and email/password (`registerWithEmail` / `loginWithEmail`). The Microsoft button is disabled ("coming soon") and there is no GitHub login. `AuthCallbackPage` is reserved for future OAuth redirect flows.
- **Writes:** saving a writing stores it in Dexie and syncs it to D1 through the API (see "Save & Publish Flow").
- **Restore:** `useSyncBackup` restores writings from D1 into Dexie when the app opens (D1 wins if its `updatedAt` is newer).
- **Leftover:** the `fflate` dependency in `package.json` is no longer used (it was for the removed BYOS backup). Remove it together with a lockfile update (`pnpm remove fflate`).

---

## Save & Publish Flow — `SaveConfirmModal`

When a user saves or publishes a writing, `SaveConfirmModal` orchestrates the flow:

1. User clicks Save or Publish.
2. Modal opens with a countdown (auto-saves after N seconds).
3. AI classification (`classify-warnings`) runs in background against the writing content.
4. If content warnings are detected, they are shown to the user before confirming.
5. On confirm, writing is saved to Dexie and synced to D1 (with `content_warnings`).

---

## AI — Cloudflare Workers AI

AI routes live in `writerclub-api` (Hono worker), not in the frontend's `workers/` directory.

### REST commands (`/ai`)

**Model:** `@cf/meta/llama-4-scout-17b-16e-instruct` — used by every AI route (creative commands via streaming, `classify-warnings` non-streaming).

> Cloudflare retired `@cf/meta/llama-3.2-3b-instruct` and `@cf/meta/llama-3.1-8b-instruct-fp8` on 2026-11-20 (calls fail with HTTP 410 / error 5028). Check the Workers AI model catalog before changing the model.

**Free tier:** 10,000 requests/day (shared across all commands)

**Available commands:** `complete`, `suggest-rhyme`, `rewrite`, `suggest-title`, `suggest-slug`, `classify-warnings`

**`classify-warnings` response:**
```json
{ "warnings": ["erotic", "violence", "suicide", "drugs", "abuse", "trauma", "love", "nature", "humor"] }
```
Valid tags: `erotic`, `violence`, `suicide`, `drugs`, `abuse`, `trauma`, `love`, `nature`, `humor`.

Classification uses a hybrid approach:
- **Keyword pre-filter** (deterministic) — catches unambiguous explicit content (keyword lists are mostly Portuguese today)
- **AI thematic classification** (probabilistic) — detects literary themes and disturbing imagery

The guiding criterion: *"Would the average reader feel uncomfortable or disturbed by this passage?"* — applies even to metaphorical language if the image itself is graphic.

**Known limitation:** if the AI call fails, the API still responds `200` with `warnings: []` (the error is in `_error`), and the frontend (`classifyWarnings`) also returns `[]` on any failure. The save modal then shows "No content warnings detected" — a failed classification looks the same as a clean text.

`content_warnings` from the D1 API is a JSON string — always `JSON.parse()` it on the frontend:
```ts
const warnings: string[] = (() => {
  try { return Array.isArray(_cw) ? _cw : (JSON.parse(_cw ?? '[]') as string[]) }
  catch { return [] }
})()
```

### GraphQL query — `reviewWriting`

**Model:** `@cf/meta/llama-4-scout-17b-16e-instruct`

Performs a full structured review of a writing. Requires auth token.

```graphql
query ReviewWriting($writingId: ID!) {
  reviewWriting(writingId: $writingId) {
    feedback
    suggestions
  }
}
```

Returns `{ feedback: String!, suggestions: [String!]! }`.
The `writingId` passed is the writing's `local_id` (IndexedDB UUID). The API fetches the writing by `local_id + author_id` (ownership check), strips HTML, and sends to Llama 4 Scout.

**Frontend usage:** called from the editor via TanStack Query (`useQuery`), result displayed in a centered modal (`editor-modal--review`).

---

## SEO & Agentic Browsing

- `index.html` carries the SEO block: `lang="pt-BR"`, title, description, canonical, Open Graph, Twitter Card, JSON-LD (`WebApplication`) and `<link rel="ard">`.
- Google Fonts are loaded asynchronously (`media="print"` + `onload`, with a `<noscript>` fallback) to avoid a render-blocking request.
- `public/robots.txt`, `public/sitemap.xml` (static routes only — `/u/:username` pages are not listed), `public/llms.txt` and `public/.well-known/ard.json`.
- `ard.json` follows the ARD manifest schema: a top-level `entries` array, each entry with `identifier` (`urn:air:<publisher>:<namespace>:<name>`), `displayName` and `type`.
- `PublicWritingPage` and `PublicProfilePage` set `document.title` and the Open Graph / Twitter tags in a `useEffect` (client-side only — this is an SPA). Those strings are hardcoded Portuguese, not i18n keys.
- The PWA manifest in `vite.config.ts` sets `lang: 'pt-BR'` and `categories`.
- Lighthouse's "Network dependency tree" insight is structural to an SPA (HTML → JS → API → data) and is not fixable without SSR.

---

## CI & Deploy

- Deploy is done by Cloudflare Pages from the Git repo. The build is `tsc -b && vite build`, so any TypeScript error fails the deploy.
- `.github/workflows/ai-review.yml` runs on pull requests: it sends the diff to Gemini 2.0 Flash and posts the review as a PR comment (`gh pr comment`). It needs the `GEMINI_API_KEY` repository secret. The review is written in English.

---

## Quality Checks & Git Hooks

Husky runs `.husky/pre-commit` on every `git commit` (installed by the `prepare` script on `pnpm install`; `git config core.hooksPath` should print `.husky/_`):

1. `lint-staged` — for staged `*.ts` / `*.tsx` files: `eslint` (errors block the commit, warnings do not) and `vitest related --run --passWithNoTests` (only the tests that import the changed files; files without any related test pass silently). lint-staged hides the output of tasks that pass.
2. `node scripts/check-i18n.mjs` — locale key parity and missing-key check (see "i18n Rules"). It always runs, even for commits that only touch JSON.

- **Accessibility (WCAG):** `eslint-plugin-jsx-a11y` recommended rules. Modal backdrops use `role="presentation"` and close only when the click target is the backdrop itself; `autoFocus` is not allowed.
- **Warnings that remain** (existing code, not blocking): `react-hooks/set-state-in-effect` (setState called directly inside an effect, in 7 files), `react-refresh/only-export-components` (`UsernameContext.tsx`) and one `exhaustive-deps` in `HomePage.tsx`.
- **Tests** live next to the code (`*.test.ts(x)`): `utils/slugify`, `utils/username`, `services/writing.service` (delete goes to the API before Dexie; failure keeps the local copy), `hooks/useWritingEditor` (a first save syncs the new id to D1), `LoginPage`, `AuthCallbackPage` (placeholder, asserts nothing). `src/test/setup.ts` polyfills `window.matchMedia` for jsdom. Screens such as `HomePage`, `FolderPage` and `ProfileEditPage`, `useSyncBackup` and `api.service` have no tests.
- Bypass in an emergency with `git commit --no-verify` (the CI does not replace these checks: it only builds and runs the AI review).

---

## Useful Commands

```bash
# Dev server
# Run in: writerclub/
npm run dev

# Build
# Run in: writerclub/
npm run build

# Type check
# Run in: writerclub/
npx tsc --noEmit

# Unit tests
# Run in: writerclub/
pnpm test

# Lint (ESLint + jsx-a11y + i18next)
# Run in: writerclub/
pnpm lint

# i18n key check
# Run in: writerclub/
pnpm check:i18n

# Preview build
# Run in: writerclub/
npm run preview

# Deploy API worker
# Run in: writerclub-api/
pnpm deploy

# D1 migrations
# Run in: writerclub-api/
wrangler d1 execute writerclub --file=src/db/schema.sql
```

---

## What to Update in This File

Update this file when:
- A new dependency is added to the stack
- A new route is created
- The DB schema changes (IndexedDB or D1)
- Auth providers or the backup/sync behavior change
- The AI worker command list or the AI model changes
- SEO assets, CI workflows or deploy steps change
- Tests, lint rules, git hooks or `scripts/check-i18n.mjs` change
- A new global code rule is established
