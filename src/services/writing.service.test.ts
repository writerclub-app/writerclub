import { describe, it, expect, vi, beforeEach } from 'vitest'

const { dbMock, unpublishMock } = vi.hoisted(() => ({
  dbMock: {
    writings: {
      add: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      get: vi.fn(),
    },
  },
  unpublishMock: vi.fn(),
}))

vi.mock('@/db', () => ({ db: dbMock }))
vi.mock('@/services/api.service', () => ({ unpublishWritingFromAPI: unpublishMock }))

import { createWriting, updateWriting, deleteWriting } from './writing.service'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('deleteWriting', () => {
  it('deletes from the API first and then locally', async () => {
    const order: string[] = []
    unpublishMock.mockImplementation(async () => { order.push('api') })
    dbMock.writings.delete.mockImplementation(async () => { order.push('local') })

    await deleteWriting('w1', 'auth-1')

    expect(unpublishMock).toHaveBeenCalledWith('auth-1', 'w1')
    expect(dbMock.writings.delete).toHaveBeenCalledWith('w1')
    expect(order).toEqual(['api', 'local'])
  })

  it('does not delete locally when the API call fails', async () => {
    unpublishMock.mockRejectedValue(new Error('Failed to unpublish writing'))

    await expect(deleteWriting('w1', 'auth-1')).rejects.toThrow('Failed to unpublish writing')
    expect(dbMock.writings.delete).not.toHaveBeenCalled()
  })
})

describe('createWriting', () => {
  it('creates a writing with an id, a slug from the title and empty warnings', async () => {
    const created = await createWriting({
      title: 'Meu Poema',
      content: '{}',
      categoryId: 'c1',
      categoryName: 'Poemas',
      isPublic: false,
      authorId: 'auth-1',
    } as Parameters<typeof createWriting>[0])

    expect(created.id).toBeTruthy()
    expect(created.slug).toBe('meu-poema')
    expect(created.contentWarnings).toEqual([])
    expect(dbMock.writings.add).toHaveBeenCalledWith(created)
  })

  it('falls back to a random slug when the title has no valid characters', async () => {
    const created = await createWriting({
      title: '!!!',
      content: '{}',
      categoryId: 'c1',
      categoryName: 'Poemas',
      isPublic: false,
      authorId: 'auth-1',
    } as Parameters<typeof createWriting>[0])

    expect(created.slug).toHaveLength(8)
  })
})

describe('updateWriting', () => {
  it('regenerates the slug when the title changes', async () => {
    await updateWriting('abcdefgh-1', { title: 'Novo Título' })

    const patch = dbMock.writings.update.mock.calls[0][1]
    expect(patch.slug).toBe('novo-titulo')
    expect(patch.updatedAt).toBeInstanceOf(Date)
  })

  it('keeps the slug untouched when the title is not changed', async () => {
    await updateWriting('abcdefgh-1', { content: '{}' })

    const patch = dbMock.writings.update.mock.calls[0][1]
    expect(patch).not.toHaveProperty('slug')
  })
})
