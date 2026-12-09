import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LoginPage } from './LoginPage'

describe('LoginPage', () => {
  it('renders the email and Google options', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    expect(screen.getByText(/enter_with_email/i)).toBeTruthy()
    expect(screen.getByText(/create_account/i)).toBeTruthy()
    expect(screen.getByText(/google/i)).toBeTruthy()
  })

  it('shows Microsoft as disabled (coming soon)', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    const button = screen.getByText(/microsoft/i).closest('button')
    expect(button?.hasAttribute('disabled')).toBe(true)
  })

  it('does not offer GitHub login', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    )
    expect(screen.queryByText(/github/i)).toBeNull()
  })
})
