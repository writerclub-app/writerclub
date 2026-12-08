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
| Global State | Zustand (backup provider only) |
| i18n | react-i18next — PT · EN · ES · IT |
| PWA | vite-plugin-pwa |
| Compression | fflate (gzip backup JSON) |
| Backup | BYOS — Google Drive / OneDrive / GitHub Gist (device backup) |
| Cloud DB | Cloudflare D1 (SQLite serverless) — full cloud backup for ALL writings |
| AI | Cloudflare Workers AI — Llama 4 Scout 17B (creative commands, content classification and writing review) |
| API | GraphQL (graphql-yoga) + REST (Hono) — via `writerclub-api` |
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

// BackupProvider interface
interface BackupProvider {
  name: 'google-drive' | 'onedrive' | 'github-gist'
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
8. **Debounce** — BYOS sync is debounced 5 minutes after every write/update/delete.

---

## i18n Rules

- Locale files: `src/locales/{pt,en,es,it}/translation.json`
- Default language: `pt`
- Key format: `snake_case` grouped by feature, e.g. `editor.toolbar.bold`
- When adding a new string, add the key to **all 4 locale files** (use the Portuguese value as a placeholder for missing translations).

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

```sql
CREATE TABLE writings (
  id                TEXT PRIMARY KEY,
  local_id          TEXT,
  author_id         TEXT NOT NULL,
  username          TEXT NOT NULL,
  slug              TEXT NOT NULL,
  title             TEXT NOT NULL,
  content           TEXT NOT NULL,
  category_name     TEXT,
  content_warnings  TEXT DEFAULT '[]',  -- JSON array stored as string
  is_public         INTEGER DEFAULT 0,
  created_at        TEXT,
  updated_at        TEXT
);
```

`content_warnings` is stored as a JSON string — parse with `JSON.parse()` on the frontend before use.

Category is **denormalized** as `category_name` string — no FK join needed.

---

## Routes

| Route | Protection | Notes |
|---|---|---|
| `/login` | Public | OAuth PKCE only |
| `/` | Protected | Home — writings list |
| `/writings/new` | Protected | Mobile: full page; Desktop: modal |
| `/writings/:id` | Protected | View / edit |
| `/folders/:id` | Protected | Writings inside a folder |
| `/profile` | Protected | Settings + backup + categories |
| `/u/:username` | Public | Public profile |
| `/u/:username/:slug` | Public | Individual public text |

---

## BYOS — Bring Your Own Storage

Login IS the backup provider. No email/password. OAuth PKCE flows run entirely in the browser.

| Provider | OAuth Flow | Storage |
|---|---|---|
| Google Drive | Google OAuth PKCE | App folder in Drive |
| OneDrive | Microsoft OAuth PKCE | App folder in OneDrive |
| GitHub | GitHub OAuth PKCE | Private Gist |

**Backup file:** `writings.json.gz` — all writings + folders + categories gzipped with fflate.

**Sync logic (hook `useSyncBackup`):**
1. On every write/update/delete, trigger a 5-minute debounce.
2. On login, sync from Cloudflare D1 (not from BYOS provider) to populate local Dexie.
3. BYOS provider is used for device-to-device backup (compressed JSON).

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
- A new BYOS provider is added
- The AI worker command list or the AI model changes
- SEO assets, CI workflows or deploy steps change
- A new global code rule is established
