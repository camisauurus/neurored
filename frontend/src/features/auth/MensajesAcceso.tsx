import { useState, type FormEvent } from 'react'
import { Info, LockKeyhole, MailCheck } from 'lucide-react'
import { api } from '@/api/client'
import { CORREO_FUNDACION } from '@/app/contacto'
import { Button, ButtonLink } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { TextField } from '@/components/ui/TextField'
import { AuthLayout, BotonVolver, MensajeAcceso } from './AuthLayout'

const icono = 'size-[26px]'

/** A04 — Cuenta bloqueada temporalmente tras 5 intentos fallidos (Figma 1:106 / 10:15524). */
export function BloqueadaPage() {
  return (
    <MensajeAcceso
      icono={<LockKeyhole className={icono} strokeWidth={1.8} />}
      titulo="Bloqueamos el acceso por seguridad"
      acciones={
        <>
          <ButtonLink to="/ingresar" replace block>
            Volver al inicio
          </ButtonLink>
          <a href={`mailto:${CORREO_FUNDACION}`} className={buttonClass({ variant: 'secondary', block: true })}>
            Contactar a la fundación
          </a>
        </>
      }
    >
      <p>Hubo 5 intentos fallidos. Podrá intentar de nuevo en 15 minutos.</p>
      <p className="mt-1.5 text-[14px] text-muted">Si no fue usted, avise a la fundación.</p>
    </MensajeAcceso>
  )
}

/** A05 — Sesión cerrada por 15 minutos de inactividad (Figma 1:125 / 10:15642). */
export function SesionCerradaPage() {
  return (
    <MensajeAcceso
      icono={<Info className={icono} strokeWidth={1.8} />}
      titulo="Su sesión se cerró"
      acciones={
        <ButtonLink to="/ingresar" replace block>
          Ingresar de nuevo
        </ButtonLink>
      }
    >
      <p>Pasaron 15 minutos sin actividad. Lo hacemos para proteger la información de los niños y niñas.</p>
    </MensajeAcceso>
  )
}

/** A06 — Recuperar contraseña (Figma 1:141 / 10:15583). La respuesta es la misma exista o no el correo. */
export function RecuperarPage() {
  const [enviado, setEnviado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const email = String(new FormData(e.currentTarget).get('email') ?? '').trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Escriba un correo válido, por ejemplo nombre@correo.cl.')
      return
    }
    setError(null)
    setEnviando(true)
    try {
      await api.auth.solicitarRecuperacion(email)
      setEnviado(true)
    } catch {
      setError('No pudimos enviar el enlace. Intente de nuevo en unos minutos.')
    } finally {
      setEnviando(false)
    }
  }

  if (enviado) {
    return (
      <MensajeAcceso
        icono={<MailCheck className={icono} strokeWidth={1.8} />}
        titulo="Revise su correo"
        acciones={
          <ButtonLink to="/ingresar" replace block>
            Volver al inicio
          </ButtonLink>
        }
      >
        <p>Si el correo está registrado, le enviamos un enlace para crear una contraseña nueva.</p>
        <p className="mt-1.5 text-[14px] text-muted">El enlace vence en 30 minutos y solo se puede usar una vez.</p>
      </MensajeAcceso>
    )
  }

  return (
    <AuthLayout decorado>
      <BotonVolver to="/ingresar" />
      <h1 className="text-[26px] leading-tight font-bold text-ink lg:text-[24px]">Recuperar contraseña</h1>
      <p className="mt-3 text-[15px] leading-[1.45] text-ink lg:mt-2 lg:text-muted">
        Escriba su correo. Le enviaremos un enlace para crear una contraseña nueva.
      </p>
      <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-[14px]" noValidate>
        <TextField
          label="Correo electrónico"
          name="email"
          type="email"
          placeholder="nombre@correo.cl"
          autoComplete="email"
          error={error ?? undefined}
          required
        />
        <Button type="submit" block disabled={enviando}>
          {enviando ? 'Enviando…' : 'Enviar enlace'}
        </Button>
      </form>
      <p className="mt-4 text-[12px] leading-[1.5] text-muted">
        Por seguridad, el enlace vence en 30 minutos y solo se puede usar una vez.
      </p>
    </AuthLayout>
  )
}
