import { render, screen } from '@testing-library/react'
import { createMemoryRouter, Outlet, RouterProvider } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { RequireRole } from './guards'

function renderEn(ruta: string, sesion?: { usuarioId: string; verificado: boolean }) {
  if (sesion) sessionStorage.setItem('neurored:sesion', JSON.stringify(sesion))
  const router = createMemoryRouter(
    [
      {
        element: (
          <AuthProvider>
            <Outlet />
          </AuthProvider>
        ),
        children: [
          { path: '/ingresar', element: <p>pantalla de ingreso</p> },
          { path: '/sin-permiso', element: <p>sin permiso</p> },
          {
            path: '/terapeuta',
            element: <RequireRole rol="terapeuta" />,
            children: [{ index: true, element: <p>panel terapeuta</p> }],
          },
        ],
      },
    ],
    { initialEntries: [ruta] },
  )
  render(<RouterProvider router={router} />)
}

describe('RequireRole (denegar por defecto, RNF03)', () => {
  it('sin sesión manda al inicio de sesión', () => {
    renderEn('/terapeuta')
    expect(screen.getByText('pantalla de ingreso')).toBeInTheDocument()
  })

  it('una cuidadora no entra al panel del terapeuta', () => {
    renderEn('/terapeuta', { usuarioId: 'u-cuidadora-marcela', verificado: true })
    expect(screen.getByText('sin permiso')).toBeInTheDocument()
  })

  it('una terapeuta sin verificar los 2 pasos no entra', () => {
    renderEn('/terapeuta', { usuarioId: 'u-terapeuta-daniela', verificado: false })
    expect(screen.getByText('pantalla de ingreso')).toBeInTheDocument()
  })

  it('la terapeuta verificada ve su panel', () => {
    renderEn('/terapeuta', { usuarioId: 'u-terapeuta-daniela', verificado: true })
    expect(screen.getByText('panel terapeuta')).toBeInTheDocument()
  })
})
