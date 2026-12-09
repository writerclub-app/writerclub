# WriterClub

A PWA for creative writing — poems, songs, short stories, and more.

## About

WriterClub is an offline-first creative writing app with rich text support, folder and category organization, Cloudflare D1 cloud sync, and an AI writing assistant with content classification and review.

## Stack

| Layer | Technology |
|---|---|
| Framework | Vite + React 19 + TypeScript |
| Styling | Tailwind CSS + awake-ui |
| Editor | Tiptap v3 |
| Local DB | Dexie.js (IndexedDB) |
| Routing | React Router v7 |
| Cache/Query | TanStack Query (React Query) |
| Global State | Zustand |
| i18n | react-i18next (PT · EN · ES · IT) |
| PWA | vite-plugin-pwa |
| Cloud DB | Cloudflare D1 (full backup, all writings) |
| AI | Cloudflare Workers AI — Llama 4 Scout 17B (creative commands, content classification and writing review) |
| Tests | Vitest + Testing Library |
| Quality | ESLint (jsx-a11y, i18next), husky + lint-staged pre-commit, i18n key check |
| CI | GitHub Actions — AI code review on pull requests (Gemini) |
| API | GraphQL (graphql-yoga) + REST (Hono) |
| Deploy | Cloudflare Pages |

## Features

- ✍️ Rich text editor (bold, italic, alignment, font size, etc.)
- 📁 Folder and category organization
- 🌐 Public profile with shareable texts via URL (`/u/:username/:slug`)
- 🔒 Privacy per text and folder (public / private)
- 🤖 AI assistant: complete text, suggest rhymes, rewrite, suggest title, suggest slug
- ⚠️ AI content classification: auto-detects sensitive themes (erotic, violence, suicide, etc.)
- 🔍 AI review: full writing review with structured feedback (grammar, style, coherence, suggestions)
- 🌍 i18n: Português, English, Español, Italiano
- 📱 Installable PWA on mobile and desktop
- 🔄 Cross-device sync via Cloudflare D1
- 🔑 Login via Google or email/password (Microsoft coming soon)

## Architecture

```
UI (components)   → renders only, no business logic
      ↓
Hooks             → orchestrates state and side effects
      ↓
Services          → business logic and transformations
      ↓
DB (Dexie / CF Worker) → data access
```

## Folder Structure

```
src/
├── components/      # UI components (dumb, props only)
│   ├── editor/      # Tiptap + Toolbar
│   ├── layout/      # Navbar, Header
│   ├── writing/     # WritingCard, WritingList, WritingForm
│   └── folder/      # FolderTree, FolderItem
├── hooks/           # Orchestration hooks
├── services/        # Business logic
├── db/              # Dexie schema + IndexedDB access
├── types/           # TypeScript interfaces per module
├── utils/           # Pure functions (slugify, formatDate, etc.)
├── store/           # Zustand (global UI state)
├── routes/          # Pages / routes
└── locales/         # Translation files (pt, en, es, it)
writerclub-api/      # Hono Cloudflare Worker (REST API + GraphQL + AI + D1)
```

## Routes

| Route | Description |
|---|---|
| `/login` | Login (Google, email/password) |
| `/` | Home — writings list (All / Folders tabs) |
| `/writings/new` | Create writing (mobile: full screen) |
| `/writings/:id` | View / edit writing |
| `/folders/:id` | Writings inside a folder |
| `/profile` | Settings, backup, categories |
| `/u/:username` | Public profile of a user |
| `/u/:username/:slug` | Individual public text |

## Getting Started

```bash
# Install dependencies
# Run in: writerclub/
npm install

# Start dev server
# Run in: writerclub/
npm run dev

# Production build
# Run in: writerclub/
npm run build

# Unit tests
# Run in: writerclub/
pnpm test

# Lint (ESLint + accessibility + i18n rules)
# Run in: writerclub/
pnpm lint

# Check that all locales have the same keys
# Run in: writerclub/
pnpm check:i18n
```

### Git hooks

On `pnpm install`, husky installs a `pre-commit` hook that runs ESLint and the related unit tests on the staged `.ts`/`.tsx` files, and the i18n key check. A commit is blocked when any of them fails. More details in `CLAUDE.md` (Quality Checks & Git Hooks).

## Principles

- **SOLID + Clean Code** — one responsibility per file
- **Dumb components** — receive props, render only
- **TypeScript strict** — no `any`
- **No prop drilling** — use Zustand or Context for cross-cutting state
- **Offline-first** — IndexedDB as source of truth; D1 is cloud backup
