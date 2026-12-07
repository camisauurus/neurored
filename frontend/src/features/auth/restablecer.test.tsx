import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { CODIGO_2_PASOS_DEMO, ENLACE_INVITACION_DEMO, ENLACE_RECUPERACION_DEMO } from '@/api/mock/fixtures'
import { RestablecerPage } from './RestablecerPage'

/** El enlace llega en el fragmento (#) de la dirección, como en el correo. */
function abrir(enlace: string) {
  window.history.replaceState(null, '', `/restablecer${enlace ? `#${enlace}` : ''}`)
  const router = createMemoryRouter(
    [
      { path: '/restablecer', element: <RestablecerPage /> },
      { path: '/ingresar', element: <p>ingresar</p> },
      { path: '/recuperar', element: <p>recuperar</p> },
    ],
    { initialEntries: ['/restablecer'] },
  )
  render(<RouterProvider router={router} />)
}

async function guardarClave(user: ReturnType<typeof userEvent.setup>, clave: string, repetir = clave) {
  await user.type(await screen.findByLabelText('Contraseña nueva'), clave)
  await user.type(screen.getByLabelText('Repita la contraseña'), repetir)
  await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }))
}

describe('A06 — contraseña nueva desde el enlace del correo', () => {
  it('sin enlace o con uno vencido, ofrece pedir otro', async () => {
    abrir('')
    expect(await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })).toBeInTheDocument()
    abrir('enlace-que-no-existe')
    expect(await screen.findAllByRole('heading', { name: 'Este enlace ya no sirve' })).not.toHaveLength(0)
  })

  it('quita el enlace de la barra de direcciones apenas lo lee', async () => {
    abrir(ENLACE_RECUPERACION_DEMO)
    await screen.findByLabelText('Contraseña nueva')
    expect(window.location.hash).toBe('')
  })

  it('con la página abierta, otro enlace (solo cambia el "#") vuelve a empezar y también se quita', async () => {
    abrir('enlace-que-no-existe')
    await screen.findByRole('heading', { name: 'Este enlace ya no sirve' })
    act(() => {
      window.history.replaceState(null, '', `/restablecer#${ENLACE_RECUPERACION_DEMO}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(await screen.findByLabelText('Contraseña nueva')).toBeInTheDocument()
    expect(window.location.hash).toBe('')
  })

  it('valida largo y coincidencia, y confirma el cambio', async () => {
    const user = userEvent.setup()
    abrir(ENLACE_RECUPERACION_DEMO)
    expect(await screen.findByText(/Hola, Marcela\./)).toBeInTheDocument()
    await guardarClave(user, 'corta')
    expect(screen.getByText(/Use al menos 12 caracteres/)).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Contraseña nueva'))
    await user.clear(screen.getByLabelText('Repita la contraseña'))
    await guardarClave(user, 'una frase bastante larga', 'otra frase bastante larga')
    expect(screen.getByText('Las dos contraseñas no coinciden.')).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Contraseña nueva'))
    await user.clear(screen.getByLabelText('Repita la contraseña'))
    await guardarClave(user, 'una frase bastante larga')
    expect(await screen.findByRole('heading', { name: 'Listo: su contraseña cambió' })).toBeInTheDocument()
  })
})

describe('F05 — primera configuración de una cuenta del equipo', () => {
  it('crea la contraseña, activa los 2 pasos y muestra los códigos de respaldo', async () => {
    const user = userEvent.setup()
    abrir(ENLACE_INVITACION_DEMO)
    expect(await screen.findByRole('heading', { name: 'Cree su contraseña' })).toBeInTheDocument()
    await guardarClave(user, 'mi primera clave segura')

    expect(await screen.findByRole('heading', { name: 'Verificación en 2 pasos' })).toBeInTheDocument()
    expect(screen.getByLabelText('Clave para la aplicación')).toHaveTextContent('JBSW Y3DP')
    const casillas = screen.getAllByRole('textbox')
    await user.type(casillas[0]!, '000000')
    await user.click(screen.getByRole('button', { name: 'Activar verificación' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('El código no es correcto')

    await user.type(screen.getAllByRole('textbox')[0]!, CODIGO_2_PASOS_DEMO)
    await user.click(screen.getByRole('button', { name: 'Activar verificación' }))
    expect(await screen.findByRole('heading', { name: 'Guarde sus códigos de respaldo' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Códigos de respaldo' }).children).toHaveLength(8)
  })
})
