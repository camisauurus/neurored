import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Layers, MessageSquareText, Phone, ShieldCheck, TriangleAlert } from 'lucide-react'
import type { AccionAlerta, FilaAlerta } from '@/api/client'
import type { Alerta } from '@/api/types'
import { Aviso } from '@/components/ui/Aviso'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { Card, Eyebrow } from '@/components/ui/Card'
import { Chip } from '@/components/ui/Chip'
import { ErrorCarga } from '@/components/ui/ErrorCarga'
import { ListRow } from '@/components/ui/ListRow'
import { EmptyState } from '@/components/ui/misc'
import { SkeletonCards } from '@/components/ui/Skeleton'
import { Toast } from '@/components/ui/Toast'
import { useAvisoRuta } from '@/components/ui/useAvisoRuta'
import { cx } from '@/lib/cx'
import { fmtCorto, fmtCuando } from '@/lib/fechas'
import { EncabezadoTerapeuta, TituloSeccion } from './comunes'
import { useAlerta, useAlertas, useResolverAlerta } from './consultas'
import { edad } from './textos'

function iconoDe(a: Alerta): { Icono: typeof Layers; tono: 'info' | 'danger' } {
  switch (a.origen) {
    case 'conflicto':
      return a.conflicto ? { Icono: Layers, tono: 'info' } : { Icono: TriangleAlert, tono: 'danger' }
    case 'familia_urgencia':
      return { Icono: Phone, tono: 'danger' }
    case 'familia_duda':
      return { Icono: MessageSquareText, tono: 'info' }
    case 'familia_permiso':
      return { Icono: ShieldCheck, tono: 'info' }
  }
}

/** Quién o qué la originó, para la fila: "Dra. Soto", "Duda de la familia". */
function origenCorto(a: Alerta): string {
  if (a.conflicto) return a.conflicto.fuente.split(' · ').at(-1) ?? ''
  if (a.origen === 'familia_duda') return 'Duda de la familia'
  if (a.origen === 'familia_urgencia') return 'Pedido de la familia'
  if (a.origen === 'familia_permiso') return 'Permisos'
  return a.detalle
}

function FilaAlertaRow({ a }: { a: FilaAlerta }) {
  const { Icono, tono } = iconoDe(a)
  return (
    <ListRow
      to={`/terapeuta/alertas/${a.id}`}
      iconTone={tono}
      icon={<Icono className="size-5" strokeWidth={1.8} />}
      title={a.titulo}
      detail={`${a.inicial} · ${origenCorto(a)} · ${fmtCuando(a.creadaEn)}`}
      chip={a.revisada ? <Chip tone="success">Revisada</Chip> : <Chip tone="danger">Abierta</Chip>}
    />
  )
}

/** C17 — Alertas detectadas por el Orquestador y avisos de la familia (Figma 9:15333 / 10:19508). */
export function AlertasPage() {
  const { data, isPending, error, refetch } = useAlertas()
  const [vista, setVista] = useState<'abiertas' | 'revisadas'>('abiertas')
  const [aviso, cerrarAviso] = useAvisoRuta()

  return (
    <div className="md:max-w-[720px]">
      <EncabezadoTerapeuta eyebrow="Detectadas por el Orquestador" title="Alertas" />
      {isPending ? (
        <SkeletonCards lineas={[3, 3]} />
      ) : error ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <>
          <div role="group" aria-label="Mostrar" className="mb-4 flex gap-2">
            <Filtro activo={vista === 'abiertas'} onClick={() => setVista('abiertas')} tono="primary">
              Abiertas ({data.abiertas.length})
            </Filtro>
            <Filtro activo={vista === 'revisadas'} onClick={() => setVista('revisadas')} tono="success">
              Revisadas
            </Filtro>
          </div>

          {vista === 'abiertas' &&
            (data.abiertas.length === 0 ? (
              <EmptyState title="Sin alertas abiertas">El Orquestador le avisará si detecta un conflicto entre indicaciones.</EmptyState>
            ) : (
              <ul className="flex flex-col gap-3">
                {data.abiertas.map((a) => (
                  <li key={a.id}>
                    <FilaAlertaRow a={a} />
                  </li>
                ))}
              </ul>
            ))}

          {data.revisadas.length > 0 && (
            <section aria-labelledby="revisadas" className={cx(vista === 'abiertas' && 'mt-6')}>
              {vista === 'abiertas' && <TituloSeccion id="revisadas">Revisadas recientemente</TituloSeccion>}
              <ul className="flex flex-col gap-3" aria-label={vista === 'revisadas' ? 'Revisadas recientemente' : undefined}>
                {data.revisadas.map((a) => (
                  <li key={a.id}>
                    <FilaAlertaRow a={a} />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {vista === 'revisadas' && data.revisadas.length === 0 && (
            <EmptyState title="Sin alertas revisadas">Las alertas que revise en los últimos 30 días aparecerán aquí.</EmptyState>
          )}
        </>
      )}
      <Toast mensaje={aviso} onCerrar={cerrarAviso} />
    </div>
  )
}

function Filtro({ activo, onClick, tono, children }: { activo: boolean; onClick: () => void; tono: 'primary' | 'success'; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={cx(
        'min-h-9 rounded-full px-4 text-[14px] font-bold transition-colors',
        activo ? 'bg-primary text-white' : tono === 'success' ? 'bg-success-soft text-success-strong' : 'bg-primary-soft text-primary-strong',
      )}
    >
      {children}
    </button>
  )
}

/** C18 — Detalle de una alerta: conflicto entre una indicación y una estrategia activa (Figma 9:15073 / 10:19593). */
export function AlertaPage() {
  const id = useParams().id ?? ''
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = useAlerta(id)
  const resolver = useResolverAlerta(id)
  const [errorAccion, setErrorAccion] = useState<string | null>(null)
  const a = data?.alerta

  async function accion(tipo: AccionAlerta) {
    if (!a) return
    setErrorAccion(null)
    try {
      await resolver.mutateAsync(tipo)
      if (tipo === 'ajustar' && a.conflicto) {
        const pregunta = `¿Cómo ajustar "${a.conflicto.estrategia.replace(/\s*\(.*\)\.?$/, '')}" ante este cambio: ${a.conflicto.indicacion}`
        navigate(`/terapeuta/ninos/${a.ninoId}/propuesta?pregunta=${encodeURIComponent(pregunta)}`)
      } else {
        navigate('/terapeuta/alertas', {
          state: { aviso: tipo === 'publicar' ? 'Indicación publicada a la familia.' : 'Alerta marcada como revisada.' },
        })
      }
    } catch {
      setErrorAccion('No pudimos guardar su decisión. Revise su conexión e intente de nuevo.')
    }
  }

  const titulo = !a ? ' ' : a.conflicto ? 'Alerta de conflicto' : a.titulo
  return (
    <div className="md:max-w-[720px]">
      <EncabezadoTerapeuta
        back="/terapeuta/alertas"
        eyebrow={data && a ? `${data.nino.inicial} · ${edad(data.nino.edad)} · ${fmtCuando(a.creadaEn)}` : ' '}
        title={titulo}
      />
      {isPending ? (
        <SkeletonCards lineas={[2, 3, 3]} />
      ) : error || !a ? (
        <ErrorCarga error={error} reintentar={refetch} />
      ) : (
        <div className="flex flex-col gap-4">
          {a.revisada ? (
            <Aviso tono="exito" titulo={`Revisada${a.revisadaEn ? ` el ${fmtCorto(a.revisadaEn)}` : ''}`}>
              {a.resolucion}
            </Aviso>
          ) : a.conflicto ? (
            <Aviso tono="alerta">La familia no verá la indicación hasta que usted la revise.</Aviso>
          ) : a.origen === 'familia_urgencia' ? (
            <Aviso tono="error">{a.detalle}</Aviso>
          ) : null}

          {a.conflicto ? (
            <>
              <Card>
                <Eyebrow>{a.conflicto.fuente}</Eyebrow>
                <p className="mt-1 text-[16px] leading-[1.5]">{a.conflicto.indicacion}</p>
              </Card>
              <Card>
                <Eyebrow>Estrategia activa que podría chocar</Eyebrow>
                <p className="mt-1 text-[16px] leading-[1.5]">{a.conflicto.estrategia}</p>
              </Card>
              <div>
                <Eyebrow>Qué sugiere el Orquestador</Eyebrow>
                <p className="mt-1 text-[16px] leading-[1.5]">{a.conflicto.sugerencia}</p>
              </div>
            </>
          ) : (
            a.origen !== 'familia_urgencia' && (
              <Card>
                <Eyebrow>{a.origen === 'familia_duda' ? 'Duda de la familia' : 'Detalle'}</Eyebrow>
                <p className="mt-1 text-[16px] leading-[1.5]">{a.detalle}</p>
              </Card>
            )
          )}

          {errorAccion && <Aviso tono="error">{errorAccion}</Aviso>}

          {!a.revisada && (
            <div className="flex flex-col gap-3 md:max-w-[440px]">
              {a.conflicto ? (
                <>
                  <Button onClick={() => void accion('ajustar')} disabled={resolver.isPending}>
                    Ajustar estrategia
                  </Button>
                  <Button variant="secondary" onClick={() => void accion('publicar')} disabled={resolver.isPending}>
                    No hay conflicto: publicar a la familia
                  </Button>
                </>
              ) : (
                <>
                  {a.origen === 'familia_urgencia' && data.contacto?.telefono && (
                    <a href={`tel:${data.contacto.telefono.replace(/\s/g, '')}`} className={buttonClass({})}>
                      Llamar a {data.contacto.nombre}
                    </a>
                  )}
                  {a.origen === 'familia_duda' && data.contacto && (
                    <a href={`mailto:${data.contacto.email}?subject=Respuesta%20a%20su%20duda`} className={buttonClass({})}>
                      Responder por correo
                    </a>
                  )}
                  <Button variant="secondary" onClick={() => void accion('revisada')} disabled={resolver.isPending}>
                    Marcar como revisada
                  </Button>
                </>
              )}
            </div>
          )}

          {a.conflicto && data.contacto && (
            <a
              href={`mailto:${data.contacto.email}?subject=Indicaci%C3%B3n%20de%20${encodeURIComponent(data.nino.inicial)}`}
              className="self-center text-[15px] font-bold text-primary-strong hover:underline md:self-start"
            >
              Hablar con {data.contacto.nombre}
            </a>
          )}
        </div>
      )}
    </div>
  )
}
