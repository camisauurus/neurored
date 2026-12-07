import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { LockKeyhole } from 'lucide-react'
import { ROLES } from '@/app/roles'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/TextField'
import { IconoCirculo } from '@/components/ui/misc'
import { AuthLayout, BotonVolver } from './AuthLayout'
import { CodigoOtp, LARGO_CODIGO } from './CodigoOtp'
import { useAuth } from './useAuth'

const vacio = () => Array.from({ length: LARGO_CODIGO }, () => '')

/** A03 — Verificación en 2 pasos (Figma 1:76 / 10:15457). Obligatoria para terapeutas, salud y administración. */
export function VerificacionPage() {
  const { pendiente2Pasos, usuario, verificarCodigo, cerrarSesion } = useAuth()
  const navigate = useNavigate()
  const [digitos, setDigitos] = useState(vacio)
  const [respaldo, setRespaldo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  if (usuario) return <Navigate to={ROLES[usuario.rol].base} replace />
  if (!pendiente2Pasos) return <Navigate to="/ingresar" replace />

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const codigo = respaldo ? String(new FormData(e.currentTarget).get('respaldo') ?? '') : digitos.join('')
    if (!respaldo && codigo.length < LARGO_CODIGO) {
      setError('Escriba los 6 dígitos del código.')
      return
    }
    setError(null)
    setEnviando(true)
    try {
      const u = await verificarCodigo(codigo)
      navigate(ROLES[u.rol].base, { replace: true })
    } catch {
      setError('El código no es correcto o ya venció. Revise su aplicación de autenticación.')
      setDigitos(vacio())
    } finally {
      setEnviando(false)
    }
  }

  return (
    <AuthLayout decorado>
      <BotonVolver to="/ingresar" onClick={cerrarSesion} />
      <h1 className="text-[26px] leading-tight font-bold text-ink lg:text-[24px]">Verificación en 2 pasos</h1>

      {/* Celular: ícono y explicación centrados */}
      <div className="mt-5 flex flex-col items-center text-center lg:hidden">
        <IconoCirculo>
          <LockKeyhole className="size-[26px]" strokeWidth={1.8} />
        </IconoCirculo>
        <h2 className="mt-4 text-[18px] font-bold text-ink">
          {respaldo ? 'Ingrese un código de respaldo' : 'Ingrese el código de 6 dígitos'}
        </h2>
        <p className="mt-0.5 text-[14px] leading-[1.45] text-muted">
          {respaldo
            ? 'Use uno de los códigos que guardó al activar la verificación.'
            : 'Ábralo en su aplicación de autenticación. Este paso es obligatorio para terapeutas y administración.'}
        </p>
      </div>
      {/* Escritorio: explicación bajo el título */}
      <p className="mt-2 hidden text-[15px] leading-[1.45] text-muted lg:block">
        {respaldo
          ? 'Ingrese uno de los códigos de respaldo que guardó al activar la verificación.'
          : 'Ingrese el código de 6 dígitos de su aplicación de autenticación. Este paso es obligatorio para terapeutas y administración.'}
      </p>

      <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-6" noValidate>
        {respaldo ? (
          <TextField
            label="Código de respaldo"
            name="respaldo"
            autoComplete="one-time-code"
            error={error ?? undefined}
            autoFocus
          />
        ) : (
          <div className="flex flex-col gap-2">
            <CodigoOtp
              digitos={digitos}
              onChange={setDigitos}
              invalido={!!error}
              describedBy={error ? 'error-codigo' : undefined}
            />
            {error && (
              <p id="error-codigo" role="alert" className="text-center text-[13px] text-danger lg:text-left">
                {error}
              </p>
            )}
          </div>
        )}
        <Button type="submit" block disabled={enviando}>
          {enviando ? 'Verificando…' : 'Verificar'}
        </Button>
      </form>

      <button
        type="button"
        onClick={() => {
          setRespaldo((r) => !r)
          setError(null)
        }}
        className="mt-6 block w-full text-center text-[15px] font-bold text-primary-strong lg:mt-4 lg:w-auto lg:text-left lg:text-[14px] lg:underline lg:decoration-[1.2px] lg:underline-offset-2"
      >
        {respaldo ? 'Usar el código de la aplicación' : 'Usar un código de respaldo'}
      </button>
      <p className="mt-[30px] text-[12px] text-muted lg:mt-4">El código cambia cada 30 segundos.</p>
    </AuthLayout>
  )
}
