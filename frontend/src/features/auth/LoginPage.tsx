import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { TriangleAlert } from 'lucide-react'
import { ApiError } from '@/api/client'
import { ROLES } from '@/app/roles'
import { Button } from '@/components/ui/Button'
import { PasswordField, TextField } from '@/components/ui/TextField'
import { AuthLayout, LogoMovil } from './AuthLayout'
import { useAuth } from './useAuth'

/** A01 — Inicio de sesión (Figma 1:43 / 10:15768) y A02 — Datos incorrectos (1:2 / 10:15697). */
export function LoginPage() {
  const { usuario, iniciarSesion } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<{ restantes?: number } | null>(null)
  const [enviando, setEnviando] = useState(false)

  if (usuario) return <Navigate to={ROLES[usuario.rol].base} replace />

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setError(null)
    setEnviando(true)
    try {
      const r = await iniciarSesion(String(form.get('email')), String(form.get('clave')))
      navigate(r.requiere2Pasos ? '/ingresar/verificacion' : ROLES[r.usuario.rol].base, { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.codigo === 'cuenta_bloqueada') {
        navigate('/ingresar/bloqueada', { replace: true })
        return
      }
      const restantes = err instanceof ApiError ? err.detalle?.restantes : undefined
      setError({ restantes: typeof restantes === 'number' ? restantes : undefined })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <AuthLayout>
      <LogoMovil />
      <h1 className="text-[24px] leading-tight font-bold text-ink">Ingresar a NeuroRed</h1>
      <p className="mt-1 text-[14px] text-muted">Use el correo que le entregó la fundación.</p>

      <form onSubmit={onSubmit} className="mt-[22px] flex flex-col gap-[14px]" noValidate>
        {error && <AlertaDatosIncorrectos restantes={error.restantes} />}
        <TextField
          label="Correo electrónico"
          name="email"
          type="email"
          placeholder="nombre@correo.cl"
          autoComplete="username"
          required
        />
        <PasswordField
          label="Contraseña"
          name="clave"
          placeholder="Escriba su contraseña"
          autoComplete="current-password"
          required
        />
        <Button type="submit" block disabled={enviando} className="lg:min-h-12 lg:w-[220px]">
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </Button>
      </form>

      <Link
        to="/recuperar"
        className="mt-[14px] inline-block text-[14px] font-bold text-primary-strong underline decoration-[1.2px] underline-offset-2"
      >
        ¿Olvidó su contraseña?
      </Link>
      <hr className="mt-[26px] border-divider" />
      <p className="mt-4 text-[12px] leading-[1.5] text-muted">
        Sus datos y los de su hijo o hija están protegidos. Solo ve la información que le corresponde según su rol.
      </p>
    </AuthLayout>
  )
}

/** A02: el mismo mensaje exista o no la cuenta, con los intentos que quedan antes del bloqueo. */
function AlertaDatosIncorrectos({ restantes }: { restantes?: number }) {
  const intentos =
    restantes === undefined
      ? ''
      : restantes === 1
        ? ' Le queda 1 intento antes de un bloqueo temporal de 15 minutos.'
        : ` Le quedan ${restantes} intentos antes de un bloqueo temporal de 15 minutos.`
  return (
    <div role="alert" className="flex gap-2.5 rounded-control bg-danger-soft px-[14px] py-3">
      <TriangleAlert className="mt-px size-5 shrink-0 text-danger" strokeWidth={1.8} aria-hidden />
      <div className="text-[13px] leading-[1.45] text-ink">
        <p className="text-[14px] font-bold">No pudimos ingresar</p>
        <p>El correo o la contraseña no coinciden.{intentos}</p>
      </div>
    </div>
  )
}
