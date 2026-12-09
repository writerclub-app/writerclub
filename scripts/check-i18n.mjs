#!/usr/bin/env node
// Pre-commit i18n check (no dependencies):
//  1. every locale has exactly the same keys as en.json
//  2. every literal t('some.key') used in src/ exists in en.json
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const LOCALES = ['en', 'pt', 'es', 'it']
const SRC = 'src'

function flatten(obj, prefix = '') {
  const keys = []
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix + k
    if (v && typeof v === 'object') keys.push(...flatten(v, key + '.'))
    else keys.push(key)
  }
  return keys
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

const errors = []
const sets = Object.fromEntries(
  LOCALES.map((l) => [l, new Set(flatten(JSON.parse(readFileSync(`${SRC}/locales/${l}.json`, 'utf8'))))]),
)

// 1. parity against en.json
for (const l of LOCALES.filter((x) => x !== 'en')) {
  for (const k of sets.en) if (!sets[l].has(k)) errors.push(`[${l}] missing key: ${k}`)
  for (const k of sets[l]) if (!sets.en.has(k)) errors.push(`[${l}] extra key (not in en): ${k}`)
}

// i18next plural forms: t('a.b', { count }) resolves to a.b_one / a.b_other / ...
const PLURALS = ['_zero', '_one', '_two', '_few', '_many', '_other', '_plural']
const hasKey = (k) => sets.en.has(k) || PLURALS.some((s) => sets.en.has(k + s))

// 2. keys used in code must exist (literal keys only; dynamic ones are skipped)
const KEY_RE = /\bt\(\s*['"]([A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+)['"]/g
const files = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f))
for (const f of files) {
  const text = readFileSync(f, 'utf8')
  for (const m of text.matchAll(KEY_RE)) {
    if (!hasKey(m[1])) errors.push(`${f}: key not found in en.json: ${m[1]}`)
  }
}

if (errors.length) {
  console.error('i18n check failed:\n' + errors.map((e) => '  - ' + e).join('\n'))
  process.exit(1)
}
console.log(`i18n check OK (${sets.en.size} keys, ${LOCALES.length} locales)`)
