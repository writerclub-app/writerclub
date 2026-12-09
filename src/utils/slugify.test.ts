import { describe, it, expect } from 'vitest'
import { slugify } from './slugify'

describe('slugify', () => {
  it('lowercases and replaces spaces with hyphens', () => {
    expect(slugify('Hello World')).toBe('hello-world')
  })

  it('removes accents', () => {
    expect(slugify('Coração Açúcar')).toBe('coracao-acucar')
  })

  it('removes special characters', () => {
    expect(slugify('Poema #1: o fim!')).toBe('poema-1-o-fim')
  })

  it('collapses repeated spaces and hyphens', () => {
    expect(slugify('a   b --- c')).toBe('a-b-c')
  })

  it('limits the slug to 80 characters', () => {
    expect(slugify('a'.repeat(200))).toHaveLength(80)
  })

  it('returns an empty string when nothing valid is left', () => {
    expect(slugify('!!!')).toBe('')
  })
})
