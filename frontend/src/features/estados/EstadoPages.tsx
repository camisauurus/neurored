import type { ReactNode } from 'react'
import { Info, LockKeyhole, TriangleAlert } from 'lucide-react'
import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router'
import { Button, ButtonLink } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { IconoCirculo, Wordmark } from '@/components/ui/misc'

const icono = 'size-[26px]'

/** G01 — Sin conexión a internet (Figma 9:14101 / 11:21581). */
export function SinConexionPage() {
  const navigate = useNavigate()
  return (
    <EstadoLayout
      icono={<TriangleAlert className={icono} strokeWidth={1.8} />}
      tono="pending"
      titulo="Sin conexión a internet"
      acciones={
        <Button block onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
          Reintentar
        </Button>
      }
    >
      Revise su conexión. Lo que escribió no se perdió.
    </EstadoLayout>
  )
}

/** G02 — Sin permiso (Figma 9:14116 / 11:21561). El mismo mensaje exista o no el recurso: no revela datos. */
export function SinPermisoPage() {
  return (
    <EstadoLayout
      icono={<LockKeyhole className={icono} strokeWidth={1.8} />}
      titulo="No tiene acceso a esta información"
      acciones={
        <ButtonLink to="/" replace block>
          Volver a mi inicio
        </ButtonLink>
      }
    >
      Solo puede ver a los niños y niñas con los que tiene un vínculo vigente.
    </EstadoLayout>
  )
}

/** G03 — Ocurrió un problema (Figma 9:14083 / 11:21539). Mensaje claro, nunca la traza del error. */
export function ErrorPage() {
  const error = useRouteError()
  const noEncontrada = isRouteErrorResponse(error) && error.status === 404
  if (import.meta.env.DEV && !noEncontrada) console.error(error)

  if (noEncontrada) {
    return (
      <EstadoLayout
        icono={<Info className={icono} strokeWidth={1.8} />}
        titulo="No encontramos esta página"
        acciones={
          <ButtonLink to="/" replace block>
            Volver a mi inicio
          </ButtonLink>
        }
      >
        Puede que el enlace haya cambiado. Vuelva a su inicio para seguir.
      </EstadoLayout>
    )
  }

  return (
    <EstadoLayout
      icono={<Info className={icono} strokeWidth={1.8} />}
      titulo="Ocurrió un problema"
      acciones={
        <>
          <Button block onClick={() => window.location.reload()}>
            Reintentar
          </Button>
          {/* Enlace normal (no del router): recarga la app desde cero tras el error. */}
          <a href="/" className={buttonClass({ variant: 'secondary', block: true })}>
            Volver a mi inicio
          </a>
        </>
      }
    >
      No es su culpa. Intente de nuevo en unos minutos. Si sigue pasando, avise a la fundación.
    </EstadoLayout>
  )
}

/** Marco común de G01–G03: mensaje centrado; en escritorio, con el logo arriba y una columna de 340 px. */
function EstadoLayout({
  icono,
  tono = 'info',
  titulo,
  children,
  acciones,
}: {
  icono: ReactNode
  tono?: 'info' | 'pending'
  titulo: string
  children: ReactNode
  acciones: ReactNode
}) {
  return (
    <div className="min-h-dvh bg-canvas px-5 pt-[116px] pb-10 md:pt-12">
      <div className="hidden justify-center md:flex">
        <Wordmark />
      </div>
      <main className="mx-auto flex max-w-[400px] flex-col items-center text-center md:mt-[68px] md:max-w-[340px]">
        <IconoCirculo tone={tono}>{icono}</IconoCirculo>
        <h1 className="mt-4 text-[20px] leading-[1.45] font-bold text-ink">{titulo}</h1>
        <p className="mt-0.5 max-w-[270px] text-[15px] leading-[1.45] text-muted md:max-w-none md:text-[14px]">{children}</p>
        <div className="mt-6 flex w-full flex-col gap-2.5">{acciones}</div>
      </main>
    </div>
  )
}
