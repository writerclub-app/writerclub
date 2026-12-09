import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'

const { createMock, updateMock, upsertMock, navigateMock } = vi.hoisted(() => ({
  createMock: vi.fn(),
  updateMock: vi.fn(),
  upsertMock: vi.fn(),
  navigateMock: vi.fn(),
}))

vi.mock('react-router-dom', () => ({ useNavigate: () => navigateMock }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('@awakr/awake-ui/toast', () => ({ useToast: () => ({ toast: vi.fn() }) }))
vi.mock('@/services/auth.service', () => ({
  loadToken: () => ({ authId: 'auth-1', accessToken: 'tok', provider: 'email' }),
}))
vi.mock('@/services/writing.service', () => ({
  createWriting: createMock,
  updateWriting: updateMock,
}))
vi.mock('@/services/api.service', () => ({
  upsertWritingToAPI: upsertMock,
  unpublishWritingFromAPI: vi.fn(),
}))
vi.mock('@/services/ai.service', () => ({ classifyWarnings: vi.fn().mockResolvedValue([]) }))

import { useWritingEditor } from './useWritingEditor'

beforeEach(() => {
  vi.clearAllMocks()
  upsertMock.mockResolvedValue(undefined)
})

describe('useWritingEditor.save', () => {
  it('syncs a brand-new writing to D1 with the id that was just created', async () => {
    createMock.mockResolvedValue({ id: 'new-writing-id-123' })
    const { result } = renderHook(() => useWritingEditor())

    await act(async () => {
      await result.current.save(false)
    })

    expect(createMock).toHaveBeenCalledTimes(1)
    expect(upsertMock).toHaveBeenCalledTimes(1)
    const [authId, payload] = upsertMock.mock.calls[0]
    expect(authId).toBe('auth-1')
    expect(payload.localId).toBe('new-writing-id-123')
    expect(payload.slug.endsWith('new-writ')).toBe(true)
  })

  it('updates an existing writing and syncs it with its own id', async () => {
    updateMock.mockResolvedValue(undefined)
    const writing = {
      id: 'existing-id-1',
      title: 'Old',
      categoryId: 'c1',
      categoryName: 'Poemas',
      isPublic: false,
    } as Parameters<typeof useWritingEditor>[0] extends infer O
      ? NonNullable<O extends { writing?: infer W } ? W : never>
      : never
    const { result } = renderHook(() => useWritingEditor({ writing }))

    await act(async () => {
      await result.current.save(false)
    })

    expect(createMock).not.toHaveBeenCalled()
    expect(updateMock).toHaveBeenCalledWith('existing-id-1', expect.any(Object))
    expect(upsertMock.mock.calls[0][1].localId).toBe('existing-id-1')
  })

  it('does not break the save when the D1 sync fails', async () => {
    createMock.mockResolvedValue({ id: 'abc12345-xyz' })
    upsertMock.mockRejectedValue(new Error('network'))
    const { result } = renderHook(() => useWritingEditor())

    await act(async () => {
      await result.current.save(false)
    })

    expect(result.current.saveStatus).not.toBe('error')
    expect(navigateMock).toHaveBeenCalledWith('/')
  })

  it('sets the error status when the local save fails', async () => {
    createMock.mockRejectedValue(new Error('db'))
    const { result } = renderHook(() => useWritingEditor())

    await act(async () => {
      await result.current.save(false)
    })

    expect(result.current.saveStatus).toBe('error')
    expect(upsertMock).not.toHaveBeenCalled()
  })
})
