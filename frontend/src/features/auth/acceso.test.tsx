import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { AuthProvider } from './AuthProvider'
import { CodigoOtp, LARGO_CODIGO } from './CodigoOtp'
import { LoginPage } from './LoginPage'

function renderLogin() {
  const router = createMemoryRouter(
    [
      { path: '/ingresar', element: <LoginPage /> },
      { path: '/ingresar/bloqueada', element: <p>bloqueada</p> },
    ],
    { initialEntries: ['/ingresar'] },
  )
  render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('A01/A02 — inicio de sesión', () => {
  it('muestra el aviso de datos incorrectos con los intentos que quedan', async () => {
    const user = userEvent.setup()
    renderLogin()
    await user.type(screen.getByLabelText('Correo electrónico'), 'nadie@correo.cl')
    await user.type(screen.getByLabelText('Contraseña'), 'equivocada')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    const alerta = await screen.findByRole('alert')
    expect(alerta).toHaveTextContent('No pudimos ingresar')
    expect(alerta).toHaveTextContent('Le quedan 4 intentos')
  })

  it('el ojo muestra y oculta la contraseña', async () => {
    const user = userEvent.setup()
    renderLogin()
    const clave = screen.getByLabelText('Contraseña')
    expect(clave).toHaveAttribute('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
    expect(clave).toHaveAttribute('type', 'text')
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
    expect(clave).toHaveAttribute('type', 'password')
  })
})

function Otp() {
  const [d, setD] = useState(() => Array.from({ length: LARGO_CODIGO }, () => ''))
  return (
    <>
      <CodigoOtp digitos={d} onChange={setD} />
      <output>{d.join('')}</output>
    </>
  )
}

describe('A03 — código de 6 dígitos', () => {
  it('avanza al escribir y retrocede con Borrar', async () => {
    const user = userEvent.setup()
    render(<Otp />)
    await user.click(screen.getByLabelText('Dígito 1 de 6'))
    await user.keyboard('482')
    expect(screen.getByRole('status')).toHaveTextContent('482')
    expect(screen.getByLabelText('Dígito 4 de 6')).toHaveFocus()

    await user.keyboard('{Backspace}')
    expect(screen.getByRole('status')).toHaveTextContent(/^48$/)
    expect(screen.getByLabelText('Dígito 3 de 6')).toHaveFocus()
  })

  it('reparte un código pegado entre las casillas e ignora lo que no son dígitos', async () => {
    const user = userEvent.setup()
    render(<Otp />)
    await user.click(screen.getByLabelText('Dígito 1 de 6'))
    await user.paste('12 34-56')
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('123456'))
    expect(screen.getByLabelText('Dígito 6 de 6')).toHaveFocus()
  })
})
