import { NavLink, Outlet, useLocation } from 'react-router'
import { TriangleAlert } from 'lucide-react'
import type { Rol } from '@/api/types'
import { ROLES, type NavItem } from '@/app/roles'
import { Avatar, Wordmark } from '@/components/ui/misc'
import { useUsuario } from '@/features/auth/useAuth'
import { useCerrarSesion } from '@/features/auth/useCerrarSesion'
import { cx } from '@/lib/cx'

/**
 * Estructura común de las pantallas con sesión.
 * - Celular (< 768 px): menú inferior flotante de hasta 4 secciones (B01).
 * - Tableta y escritorio (≥ 768 px): barra lateral blanca de 212 px (C01).
 */
export function AppShell({ rol }: { rol: Rol }) {
  const config = ROLES[rol]
  return (
    <div data-tema={rol} className="relative min-h-dvh overflow-x-clip bg-canvas">
      {/* Primer elemento con Tab: salta el menú (WCAG 2.4.1). Solo se ve al recibir el foco. */}
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-control focus:bg-white focus:px-4 focus:py-3 focus:text-[14px] focus:font-bold focus:text-primary-strong focus:shadow-[0_4px_20px_rgba(31,41,51,0.12)]"
      >
        Saltar al contenido
      </a>
      {/* Degradado y círculos decorativos del encabezado (Figma 4:3094–4:3096 y 10:17999) */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-60 bg-linear-to-b from-primary-soft to-canvas md:left-60" />
      <div aria-hidden className="pointer-events-none absolute -top-[70px] -right-20 size-[220px] rounded-full bg-primary/6 md:hidden" />
      <div aria-hidden className="pointer-events-none absolute -top-20 right-[30px] size-[140px] rounded-full bg-primary/5 md:hidden" />

      <Sidebar rol={rol} />

      <main id="contenido" tabIndex={-1} className="relative mx-auto outline-none max-w-[480px] px-5 pt-10 pb-32 md:ml-60 md:max-w-none md:px-8 md:pt-7 md:pb-10 print:ml-0 print:pb-0">
        <Outlet />
      </main>

      <BottomNav items={config.nav} />
    </div>
  )
}

function Sidebar({ rol }: { rol: Rol }) {
  const config = ROLES[rol]
  const usuario = useUsuario()
  const cerrarSesion = useCerrarSesion()
  const { pathname } = useLocation()

  return (
    <aside className="fixed inset-y-4 left-4 z-20 hidden w-[212px] flex-col rounded-[24px] bg-white p-3 md:flex print:hidden">
      <div className="px-2 pt-5 pb-7">
        <Wordmark />
      </div>
      <p className="px-2 pb-3 text-[10px] font-bold uppercase text-muted">{config.etiqueta}</p>
      <nav aria-label="Principal" className="flex flex-col gap-2">
        {config.nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cx(
                'flex h-11 items-center gap-3 rounded-[14px] px-3 text-[14px] transition-colors',
                isActive || activoExtra(item, pathname) ? 'bg-primary font-bold text-white' : 'text-ink hover:bg-canvas',
              )
            }
          >
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </NavLink>
        ))}
        {config.urgente && (
          <NavLink
            to={config.urgente.to}
            className="mt-3 flex h-11 items-center gap-3 rounded-[14px] bg-danger-soft px-3 text-[14px] font-bold text-danger hover:bg-[#fbdcd8]"
          >
            <TriangleAlert className="size-5" aria-hidden />
            {config.urgente.label}
          </NavLink>
        )}
      </nav>
      <div className="mt-auto flex items-center gap-3 rounded-control bg-canvas p-3">
        <Avatar initials={usuario.iniciales} />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-bold text-ink">{usuario.nombre}</p>
          <button
            type="button"
            onClick={cerrarSesion}
            className="text-[12px] text-muted hover:text-primary-strong hover:underline"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    </aside>
  )
}

/** La sección también queda marcada en sus subpáginas (por ejemplo, el informe dentro de Inicio). */
function activoExtra(item: NavItem, pathname: string) {
  return item.activoEn?.some((p) => pathname === p || pathname.startsWith(`${p}/`)) ?? false
}

function BottomNav({ items }: { items: NavItem[] }) {
  const { pathname } = useLocation()
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-3 bottom-3 z-20 mx-auto flex h-[68px] max-w-[456px] items-center justify-around rounded-full bg-white px-[7px] shadow-[0_4px_20px_rgba(31,41,51,0.08)] md:hidden print:hidden"
    >
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) =>
            cx(
              'flex h-[54px] min-w-[78px] flex-1 flex-col items-center justify-center gap-1 rounded-full text-[11px] transition-colors',
              isActive || activoExtra(item, pathname) ? 'bg-primary-soft font-bold text-primary-strong' : 'text-muted',
            )
          }
        >
          <item.icon className="size-[22px]" aria-hidden strokeWidth={1.75} />
          {item.label}
        </NavLink>
      ))}
    </nav>
  )
}
