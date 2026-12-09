import { describe, it, expect } from 'vitest'
import { validateUsername, normalizeUsername, suggestUsernames } from './username'

describe('validateUsername', () => {
  it('accepts a valid username', () => {
    expect(validateUsername('writer123')).toBeNull()
  })

  it('rejects usernames shorter than 3 characters', () => {
    expect(validateUsername('ab')).not.toBeNull()
  })

  it('rejects usernames longer than 15 characters', () => {
    expect(validateUsername('a'.repeat(16))).not.toBeNull()
  })

  it('rejects characters other than letters and numbers', () => {
    expect(validateUsername('my_name')).not.toBeNull()
    expect(validateUsername('my-name')).not.toBeNull()
  })

  it('rejects blocked words, including inside a longer name', () => {
    expect(validateUsername('admin')).not.toBeNull()
    expect(validateUsername('superadmin1')).not.toBeNull()
  })

  it('is case-insensitive', () => {
    expect(validateUsername('Writer123')).toBeNull()
  })
})

describe('normalizeUsername', () => {
  it('removes accents, symbols and spaces, and lowercases', () => {
    expect(normalizeUsername('José da Silva!')).toBe('josedasilva')
  })

  it('limits the result to 15 characters', () => {
    expect(normalizeUsername('a'.repeat(30))).toHaveLength(15)
  })
})

describe('suggestUsernames', () => {
  it('returns an empty list when the name has no valid characters', () => {
    expect(suggestUsernames('!!!')).toEqual([])
  })

  it('returns only valid, unique suggestions', () => {
    const list = suggestUsernames('Maria Fernanda')
    expect(list.length).toBeGreaterThan(0)
    expect(new Set(list).size).toBe(list.length)
    for (const s of list) expect(validateUsername(s)).toBeNull()
  })
})
