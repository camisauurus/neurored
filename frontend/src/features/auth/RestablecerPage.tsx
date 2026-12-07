import { useEffect, useState, type FormEvent } from 'react'
import { CircleCheck, KeyRound, LinkIcon, ShieldCheck } from 'lucide-react'
import { api } from '@/api/client'
import { ApiError } from '@/api/errors'
import type { ResultadoClave, TipoEnlace } from '@/api/mock/auth'
import { Button, ButtonLink } from '@/components/ui/Button'
import { TextField } from '@/components/ui/TextField'
import { AuthLayout, MensajeAcceso } from './AuthLayout'
import { CodigoOtp, LARGO_CODIGO } from './CodigoOtp'

const CLAVE_MIN = 12
const CLAVE_MAX = 128
const icono = 'size-[26px]'
const vacio = () => Array.from({ length: LARGO_CODIGO }, () => '')

type Paso =
  | { tipo: 'revisando' }
  | { tipo: 'invalido' }
  | { tipo: 'clave'; enlace: TipoEnlace; nombre: string }
  | { tipo: 'dosPasos'; datos: Required<ResultadoClave> }
  | { tipo: 'respaldo'; codigos: string[] }
  | { tipo: 'listo' }

const esEnlaceInvalido = (e: unknown) => e instanceof ApiError && e.message === 'enlace_invalido'

/**
 * A06 y F05 — Crear la contraseña desde el enlace del correo: el de "¿Olvidó su contraseña?" o el
 * que recibe una terapeuta cuando administración crea su cuenta. Si la cuenta pide verificación en
 * 2 pasos y aún no la tiene, se configura aquí mismo. El enlace va después de "#": no viaja a ningún
 * servidor, y se quita de la barra de direcciones apenas se lee.
 */
export function RestablecerPage() {
  const [enlace, setEnlace] = useState(() => ({ token: window.location.hash.slice(1), vez: 0 }))
  // Abrir un enlace (otro o el mismo) con la página ya abierta solo cambia el "#": se vuelve a empezar.
  useEffect(() => {
    const alCambiar = () => {
      const token = window.location.hash.slice(1)
      if (token) setEnlace((e) => ({ token, vez: e.vez + 1 }))
    }
    window.addEventListener('hashchange', alCambiar)
    return () => window.removeEventListener('hashchange', alCambiar)
  }, [])
  return <Restablecer key={enlace.vez} token={enlace.token} />
}

function Restablecer({ token }: { token: string }) {
  const [paso, setPaso] = useState<Paso>(() => (token ? { tipo: 'revisando' } : { tipo: 'invalido' }))

  useEffect(() => {
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname)
    if (!token) return
    let vigente = true
    api.auth
      .revisarEnlace(token)
      .then((e) => vigente && setPaso({ tipo: 'clave', enlace: e.tipo, nombre: e.nombreCorto }))
      .catch(() => vigente && setPaso({ tipo: 'invalido' }))
    return () => {
      vigente = false
    }
  }, [token])

  switch (paso.tipo) {
    case 'revisando':
      return (
        <AuthLayout>
          <p role="status" className="pt-[60px] text-center text-[15px] text-muted lg:pt-0">
            Revisando el enlace…
          </p>
        </AuthLayout>
      )
    case 'invalido':
      return (
        <MensajeAcceso
          icono={<LinkIcon className={icono} strokeWidth={1.8} />}
          titulo="Este enlace ya no sirve"
          acciones={
            <>
              <ButtonLink to="/recuperar" replace block>
                Pedir un enlace nuevo
              </ButtonLink>
              <ButtonLink to="/ingresar" replace block variant="secondary">
                Volver al inicio
              </ButtonLink>
            </>
          }
        >
          <p>Los enlaces vencen y solo se pueden usar una vez.</p>
          <p className="mt-1.5 text-[14px] text-muted">Si su cuenta es nueva y el enlace venció, pida uno nuevo con su correo.</p>
        </MensajeAcceso>
      )
    case 'clave':
      return (
        <PasoClave
          token={token}
          enlace={paso.enlace}
          nombre={paso.nombre}
          alInvalido={() => setPaso({ tipo: 'invalido' })}
          alGuardar={(r) =>
            setPaso(r.configurar2Pasos && r.secreto && r.uri && r.enrolamiento ? { tipo: 'dosPasos', datos: r as Required<ResultadoClave> } : { tipo: 'listo' })
          }
        />
      )
    case 'dosPasos':
      return <PasoDosPasos datos={paso.datos} alActivar={(codigos) => setPaso({ tipo: 'respaldo', codigos })} />
    case 'respaldo':
      return <PasoRespaldo codigos={paso.codigos} />
    case 'listo':
      return (
        <MensajeAcceso
          icono={<CircleCheck className={icono} strokeWidth={1.8} />}
          titulo="Listo: su contraseña cambió"
          acciones={
            <ButtonLink to="/ingresar" replace block>
              Ingresar
            </ButtonLink>
          }
        >
          <p>Ya puede ingresar con su contraseña nueva.</p>
          <p className="mt-1.5 text-[14px] text-muted">Por seguridad, cerramos las sesiones que tenía abiertas en otros dispositivos.</p>
        </MensajeAcceso>
      )
  }
}

function PasoClave({
  token,
  enlace,
  nombre,
  alInvalido,
  alGuardar,
}: {
  token: string
  enlace: TipoEnlace
  nombre: string
  alInvalido: () => void
  alGuardar: (r: ResultadoClave) => void
}) {
  const [errores, setErrores] = useState<{ clave?: string; repetir?: string; general?: string }>({})
  const [enviando, setEnviando] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const datos = new FormData(e.currentTarget)
    const clave = String(datos.get('clave') ?? '')
    const repetir = String(datos.get('repetir') ?? '')
    if (clave.length < CLAVE_MIN) return setErrores({ clave: `Use al menos ${CLAVE_MIN} caracteres. Puede ser una frase.` })
    if (clave.length > CLAVE_MAX) return setErrores({ clave: `Use como máximo ${CLAVE_MAX} caracteres.` })
    if (clave !== repetir) return setErrores({ repetir: 'Las dos contraseñas no coinciden.' })
    setErrores({})
    setEnviando(true)
    try {
      alGuardar(await api.auth.crearClave(token, clave))
    } catch (err) {
      if (esEnlaceInvalido(err)) alInvalido()
      else setErrores({ general: 'No pudimos guardar la contraseña. Intente de nuevo en unos minutos.' })
    } finally {
      setEnviando(false)
    }
  }

  return (
    <AuthLayout decorado>
      <h1 className="text-[26px] leading-tight font-bold text-ink lg:text-[24px]">
        {enlace === 'invitacion' ? 'Cree su contraseña' : 'Cree una contraseña nueva'}
      </h1>
      <p className="mt-3 text-[15px] leading-[1.45] text-ink lg:mt-2 lg:text-muted">
        Hola, {nombre}.{' '}
        {enlace === 'invitacion'
          ? 'La fundación creó su cuenta en NeuroRed. Elija una contraseña para ingresar.'
          : 'Elija una contraseña que no haya usado antes.'}
      </p>
      <form onSubmit={onSubmit} className="mt-5 flex flex-col gap-[14px]" noValidate>
        {errores.general && (
          <p role="alert" className="text-[13px] text-danger">
            {errores.general}
          </p>
        )}
        <TextField
          label="Contraseña nueva"
          name="clave"
          type="password"
          autoComplete="new-password"
          maxLength={CLAVE_MAX}
          hint={`Al menos ${CLAVE_MIN} caracteres. Una frase fácil de recordar sirve.`}
          error={errores.clave}
          autoFocus
        />
        <TextField label="Repita la contraseña" name="repetir" type="password" autoComplete="new-password" maxLength={CLAVE_MAX} error={errores.repetir} />
        <Button type="submit" block disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar contraseña'}
        </Button>
      </form>
    </AuthLayout>
  )
}

function PasoDosPasos({ datos, alActivar }: { datos: Required<ResultadoClave>; alActivar: (codigos: string[]) => void }) {
  const [digitos, setDigitos] = useState(vacio)
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const clave = datos.secreto.match(/.{1,4}/g)?.join(' ') ?? datos.secreto

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const codigo = digitos.join('')
    if (codigo.length < LARGO_CODIGO) return setError('Escriba los 6 dígitos del código.')
    setError(null)
    setEnviando(true)
    try {
      alActivar((await api.auth.activarDosPasos(datos.enrolamiento, codigo)).codigosRespaldo)
    } catch (err) {
      setDigitos(vacio())
      setError(
        err instanceof ApiError && err.codigo === 'codigo_invalido'
          ? 'El código no es correcto. Revise que la hora de su celular esté al día y escriba el código que aparece ahora.'
          : 'No pudimos activar la verificación. Si pasaron más de 15 minutos, pida un enlace nuevo.',
      )
    } finally {
      setEnviando(false)
    }
  }

  return (
    <AuthLayout decorado>
      <h1 className="text-[26px] leading-tight font-bold text-ink lg:text-[24px]">Verificación en 2 pasos</h1>
      <p className="mt-3 text-[15px] leading-[1.45] text-ink lg:mt-2 lg:text-muted">
        Su contraseña quedó guardada. Para proteger la información de los niños y niñas, su cuenta pide además un código de su celular.
      </p>
      <ol className="mt-5 flex flex-col gap-4 text-[15px] leading-[1.45] text-ink">
        <li>
          <span className="font-bold">1. </span>
          Abra una aplicación de autenticación (por ejemplo, Google Authenticator o Microsoft Authenticator) y agregue una cuenta con
          esta clave:
          <code aria-label="Clave para la aplicación" className="mt-2 block rounded-control bg-canvas px-3 py-2 text-center font-mono text-[16px] tracking-wider select-all">
            {clave}
          </code>
          <a href={datos.uri} className="mt-2 inline-block text-[14px] font-bold text-primary-strong underline underline-offset-2 lg:hidden">
            Abrir en la aplicación del celular
          </a>
        </li>
        <li>
          <span className="font-bold">2. </span>Escriba el código de 6 dígitos que le muestra la aplicación.
        </li>
      </ol>
      <form onSubmit={onSubmit} className="mt-4 flex flex-col gap-6" noValidate>
        <div className="flex flex-col gap-2">
          <CodigoOtp digitos={digitos} onChange={setDigitos} invalido={!!error} describedBy={error ? 'error-codigo' : undefined} />
          {error && (
            <p id="error-codigo" role="alert" className="text-center text-[13px] text-danger lg:text-left">
              {error}
            </p>
          )}
        </div>
        <Button type="submit" block disabled={enviando}>
          {enviando ? 'Activando…' : 'Activar verificación'}
        </Button>
      </form>
    </AuthLayout>
  )
}

function PasoRespaldo({ codigos }: { codigos: string[] }) {
  return (
    <MensajeAcceso
      icono={<ShieldCheck className={icono} strokeWidth={1.8} />}
      titulo="Guarde sus códigos de respaldo"
      acciones={
        <ButtonLink to="/ingresar" replace block>
          Ya los guardé, ingresar
        </ButtonLink>
      }
    >
      <p>Si pierde su celular, puede ingresar con uno de estos códigos. Cada uno sirve una sola vez y no los volveremos a mostrar.</p>
      <ul aria-label="Códigos de respaldo" className="mt-4 grid grid-cols-2 gap-2 font-mono text-[15px] select-all">
        {codigos.map((c) => (
          <li key={c} className="rounded-control bg-canvas px-2 py-1.5">
            {c}
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-[14px] text-muted">
        <KeyRound className="size-4" aria-hidden /> Anótelos en papel o en un lugar seguro.
      </p>
    </MensajeAcceso>
  )
}
