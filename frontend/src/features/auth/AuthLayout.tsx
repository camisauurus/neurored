import type { ReactNode } from 'react'
import ilustracionUrl from '@/assets/ilustracion-red.svg'
import logoBlancoUrl from '@/assets/logo-blanco.svg'
import { BackButton } from '@/components/ui/BackButton'
import { IconoCirculo, Wordmark } from '@/components/ui/misc'

/**
 * Marco de las pantallas de Acceso (A01–A06).
 * - Celular y tableta: una columna sobre fondo #F3F5F9 (Figma 1:43).
 * - Escritorio (≥ 1024 px): panel azul de marca a la izquierda y el formulario a la derecha (Figma 10:15768).
 */
export function AuthLayout({ children, decorado = false }: { children: ReactNode; decorado?: boolean }) {
  return (
    <div className="min-h-dvh bg-canvas lg:flex lg:bg-white lg:p-4">
      <PanelMarca />
      <main className="relative flex flex-1 justify-center overflow-x-clip lg:items-center">
        {decorado && (
          <div aria-hidden className="lg:hidden">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-60 bg-linear-to-b from-primary-soft to-canvas" />
            <div className="pointer-events-none absolute -top-[70px] -right-20 size-[220px] rounded-full bg-primary/6" />
            <div className="pointer-events-none absolute -top-20 right-[30px] size-[140px] rounded-full bg-primary/5" />
          </div>
        )}
        <div className="relative w-full max-w-[440px] px-5 pt-9 pb-10 lg:max-w-[400px] lg:px-0 lg:py-10">{children}</div>
      </main>
    </div>
  )
}

function PanelMarca() {
  return (
    <div className="relative hidden w-[528px] shrink-0 flex-col overflow-hidden rounded-[28px] bg-linear-124 from-primary to-primary-strong px-12 pt-[46px] pb-12 text-white lg:flex">
      <div aria-hidden className="pointer-events-none absolute -top-[70px] left-80 size-80 rounded-full bg-white/6" />
      <div aria-hidden className="pointer-events-none absolute top-[600px] -left-[60px] size-[280px] rounded-full bg-white/5" />
      <p className="relative flex items-center gap-2.5">
        <img src={logoBlancoUrl} alt="" width={32} height={33} />
        <span className="text-[25px] font-bold">NeuroRed</span>
      </p>
      <img src={ilustracionUrl} alt="" width={432} height={300} className="relative mt-[46px] rounded-[14px]" />
      <p className="relative mt-7 text-[24px] leading-[1.3] font-bold">
        Familia, escuela y equipo de salud, conectados en torno a cada niño o niña.
      </p>
      <p className="relative mt-2 text-[15px] text-[#d4e1ee]">
        Un plan único, explicado en palabras simples y aprobado por su terapeuta.
      </p>
    </div>
  )
}

/** Logo centrado de A01 en celular; en escritorio ya está en el panel. */
export function LogoMovil() {
  return (
    <div className="flex justify-center pt-3 pb-9 lg:hidden">
      <Wordmark size="lg" />
    </div>
  )
}

/** Botón "volver": círculo blanco en celular (A03, A06) y enlace "‹ Volver" en escritorio. */
export function BotonVolver({ to, onClick }: { to: string; onClick?: () => void }) {
  return (
    <div className="mb-5 lg:mb-4">
      <BackButton to={to} onClick={onClick} desde="lg" />
    </div>
  )
}

/** A04 y A05: mensaje centrado con ícono, título, explicación y acciones. */
export function MensajeAcceso({
  icono,
  titulo,
  children,
  acciones,
}: {
  icono: ReactNode
  titulo: string
  children: ReactNode
  acciones: ReactNode
}) {
  return (
    <AuthLayout>
      <div className="flex flex-col items-center pt-[60px] text-center lg:pt-0">
        <IconoCirculo>{icono}</IconoCirculo>
        <h1 className="mt-4 text-[20px] leading-[1.45] font-bold text-ink">{titulo}</h1>
        <div className="mt-1 text-[15px] leading-[1.45] text-ink">{children}</div>
        <div className="mt-6 flex w-full flex-col gap-2.5">{acciones}</div>
      </div>
    </AuthLayout>
  )
}
