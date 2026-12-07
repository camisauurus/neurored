import { comoUsuario, ConfirmarYLanzar, type Cliente, type Pool } from '../../db.ts'
import { ApiError } from '../../errores.ts'
import { registrarDenegacion, type Actor } from '../acceso/repositorio.ts'
import { auditar } from '../auditoria/auditoria.ts'
import { aDto, hoyLocal, usuarioPorId, type UsuarioDto } from '../auth/usuarios.ts'
import { ts } from '../terapeuta/dto.ts'

/**
 * Servicios del docente (D01–D08). Mismos contratos que `frontend/src/api/mock/docente.ts`.
 *
 * Solo ve estudiantes con vínculo y autorización 'escuela' vigente del representante legal, y de
 * ellos solo la orientación para el aula aprobada por la terapeuta: nunca diagnósticos, medicación
 * ni registros clínicos. Además de este servicio, la base lo hace cumplir (005_docente.sql).
 */

export const MAX_OBSERVACION_AULA = 500
export const MAX_COMENTARIO_EQUIPO = 300
export const APOYOS_AULA = ['Pausa activa', 'Anticipación visual', 'Lugar cerca del docente', 'Tiempo extra'] as const
export const PARTICIPACIONES = ['baja', 'media', 'alta'] as const
export type Participacion = (typeof PARTICIPACIONES)[number]

export interface EstudianteResumen {
  id: string
  inicial: string
  codigo: string
  curso?: string
}

export interface FilaEstudiante {
  nino: EstudianteResumen
  acceso: boolean
  sinAccesoDesde?: string
  motivo?: 'vencido' | 'revocado'
  orientacion?: { id: string; titulo: string }
  nueva: boolean
}

export interface OrientacionDocente {
  id: string
  titulo: string
  descripcion: string
  queObservar: string
  duracionMin?: number
  aprobadaPor: string
  aprobadaEn?: string
}

export type DetalleEstudiante =
  | { acceso: true; nino: EstudianteResumen; orientacion: OrientacionDocente | null; autorizadoHasta?: string }
  | { acceso: false; nino: EstudianteResumen; motivo: 'vencido' | 'revocado'; desde: string }

export interface DatosObservacion {
  participacion: Participacion
  apoyos: string[]
  comoSeRegulo: string
  comentario?: string
}

const NOTIF_DOCENTE = { orientaciones: true }
const sinPermiso = () => new ConfirmarYLanzar(new ApiError('sin_permiso'))

type EstadoAcceso = { acceso: true; hasta?: string } | { acceso: false; motivo: 'vencido' | 'revocado'; fecha: string }

interface FilaVinculo {
  nino_id: string
  inicial: string
  codigo: string
  curso: string | null
  plan_id: string
  otorgado_en: Date | null
  revocado_en: Date | null
  vigente_hasta: string | null
}

/**
 * Estudiantes con vínculo vigente y una autorización 'escuela' alguna vez otorgada a este docente.
 * Con la autorización vencida o revocada el docente ve el nombre en su lista, pero no la información (D06).
 */
const SQL_VINCULOS = `
  SELECT n.id AS nino_id, n.inicial, n.codigo, n.curso, p.id AS plan_id, k.otorgado_en, k.revocado_en,
         to_char(k.vigente_hasta, 'YYYY-MM-DD') AS vigente_hasta
  FROM vinculo v
  JOIN nino n ON n.id = v.nino_id
  JOIN LATERAL (
    SELECT otorgado_en, revocado_en, vigente_hasta FROM consentimiento c
    WHERE c.nino_id = v.nino_id AND c.usuario_id = v.usuario_id AND c.actor = 'escuela' AND c.otorgado_en IS NOT NULL
    ORDER BY c.otorgado_en DESC LIMIT 1
  ) k ON true
  LEFT JOIN plan_terapeutico p ON p.nino_id = n.id
  WHERE v.usuario_id = $1 AND v.vigente`

function estadoDe(f: FilaVinculo, hoy: string): EstadoAcceso {
  if (f.revocado_en) return { acceso: false, motivo: 'revocado', fecha: ts(f.revocado_en)!.slice(0, 10) }
  if (f.vigente_hasta && f.vigente_hasta < hoy) return { acceso: false, motivo: 'vencido', fecha: f.vigente_hasta }
  return f.vigente_hasta ? { acceso: true, hasta: f.vigente_hasta } : { acceso: true }
}

const resumen = (f: FilaVinculo): EstudianteResumen => ({
  id: f.nino_id,
  inicial: f.inicial,
  codigo: f.codigo,
  ...(f.curso ? { curso: f.curso } : {}),
})

interface FilaOrientacion {
  id: string
  titulo: string
  descripcion: string
  que_observar: string
  duracion_min: number | null
  aprobada_en: Date | null
  vista_por_docente: boolean
  aprobada_por: string | null
}

/** Orientación aprobada más reciente para este docente (la seguridad por filas ya oculta las demás). */
async function vigente(c: Cliente, planId: string, docenteId: string): Promise<FilaOrientacion | null> {
  const r = await c.query<FilaOrientacion>(
    `SELECT o.id, o.titulo, o.descripcion, o.que_observar, o.duracion_min, o.aprobada_en, o.vista_por_docente, u.nombre_corto AS aprobada_por
     FROM orientacion_aula o LEFT JOIN usuario u ON u.id = o.aprobada_por
     WHERE o.plan_id = $1 AND o.docente_id = $2 AND o.estado = 'aprobada'
     ORDER BY coalesce(o.aprobada_en, o.creada_en) DESC LIMIT 1`,
    [planId, docenteId],
  )
  return r.rows[0] ?? null
}

export function crearServicioDocente(pool: Pool) {
  const como = <T>(actor: Actor, fn: (c: Cliente) => Promise<T>) => comoUsuario(pool, actor.id, fn)

  async function exigirDocente(c: Cliente, actor: Actor, recurso: string): Promise<UsuarioDto> {
    if (actor.rol !== 'docente') {
      await registrarDenegacion(c, actor.id, recurso, 'rol_sin_acceso', null)
      throw sinPermiso()
    }
    return aDto((await usuarioPorId(c, actor.id))!)
  }

  /** Estudiante vinculado (con o sin acceso vigente). Sin vínculo ni autorización: "sin permiso", auditado. */
  async function vinculado(c: Cliente, actor: Actor, ninoId: string, recurso: string) {
    const r = await c.query<FilaVinculo>(`${SQL_VINCULOS} AND v.nino_id = $2`, [actor.id, ninoId])
    const f = r.rows[0]
    if (!f) {
      await registrarDenegacion(c, actor.id, recurso, 'sin_vinculo_o_consentimiento', null)
      throw sinPermiso()
    }
    return { fila: f, estado: estadoDe(f, hoyLocal()) }
  }

  async function preferencias(c: Cliente, usuarioId: string) {
    const r = await c.query<{ datos: Record<string, unknown> }>('SELECT datos FROM preferencia_notificacion WHERE usuario_id = $1', [usuarioId])
    const d = r.rows[0]?.datos ?? {}
    return { orientaciones: typeof d.orientaciones === 'boolean' ? d.orientaciones : NOTIF_DOCENTE.orientaciones }
  }

  return {
    /** D01 — Mis estudiantes: primero los con acceso, luego las orientaciones nuevas. */
    estudiantes: (actor: Actor) =>
      como(actor, async (c) => {
        const docente = await exigirDocente(c, actor, 'docente.estudiantes')
        const hoy = hoyLocal()
        const filas: FilaEstudiante[] = []
        for (const f of (await c.query<FilaVinculo>(SQL_VINCULOS, [actor.id])).rows) {
          const e = estadoDe(f, hoy)
          if (!e.acceso) {
            filas.push({ nino: resumen(f), acceso: false, sinAccesoDesde: e.fecha, motivo: e.motivo, nueva: false })
            continue
          }
          const o = f.plan_id ? await vigente(c, f.plan_id, actor.id) : null
          filas.push({
            nino: resumen(f),
            acceso: true,
            ...(o ? { orientacion: { id: o.id, titulo: o.titulo } } : {}),
            nueva: !!o && !o.vista_por_docente,
          })
        }
        filas.sort(
          (a, b) => Number(b.acceso) - Number(a.acceso) || Number(b.nueva) - Number(a.nueva) || a.nino.inicial.localeCompare(b.nino.inicial),
        )
        return { docente, filas }
      }),

    /** D02 / D06 — Orientación para el aula, o aviso de autorización vencida. Abrirla la marca como vista. */
    estudiante: (actor: Actor, ninoId: string) =>
      como(actor, async (c): Promise<DetalleEstudiante> => {
        await exigirDocente(c, actor, 'docente.estudiante')
        const { fila, estado } = await vinculado(c, actor, ninoId, `nino:${ninoId}`)
        if (!estado.acceso) return { acceso: false, nino: resumen(fila), motivo: estado.motivo, desde: estado.fecha }
        const o = fila.plan_id ? await vigente(c, fila.plan_id, actor.id) : null
        if (o && !o.vista_por_docente) {
          await c.query('UPDATE orientacion_aula SET vista_por_docente = true WHERE id = $1 AND docente_id = $2', [o.id, actor.id])
        }
        return {
          acceso: true,
          nino: resumen(fila),
          ...(estado.hasta ? { autorizadoHasta: estado.hasta } : {}),
          orientacion: o
            ? {
                id: o.id,
                titulo: o.titulo,
                descripcion: o.descripcion,
                queObservar: o.que_observar,
                ...(o.duracion_min ? { duracionMin: o.duracion_min } : {}),
                aprobadaPor: o.aprobada_por ?? 'la terapeuta',
                ...(o.aprobada_en ? { aprobadaEn: ts(o.aprobada_en) } : {}),
              }
            : null,
        }
      }),

    /** D03 → D04 — Registra la observación del día; llega al plan y a la terapeuta responsable. */
    registrarObservacion: (actor: Actor, ninoId: string, datos: DatosObservacion) =>
      como(actor, async (c) => {
        const yo = await exigirDocente(c, actor, 'docente.observacion')
        const { fila, estado } = await vinculado(c, actor, ninoId, `nino:${ninoId}`)
        if (!estado.acceso || !fila.plan_id) {
          await registrarDenegacion(c, actor.id, `nino:${ninoId}`, 'consentimiento_no_vigente', ninoId)
          throw sinPermiso()
        }
        const texto = datos.comoSeRegulo.trim()
        const comentario = datos.comentario?.trim() || undefined
        const apoyos = [...new Set(datos.apoyos)].filter((a) => (APOYOS_AULA as readonly string[]).includes(a))
        const o = await vigente(c, fila.plan_id, actor.id)
        const r = await c.query<{ id: string }>(
          `INSERT INTO registro (plan_id, tipo, autor_id, titulo, detalle, contenido)
           VALUES ($1, 'observacion_escolar', $2, $3, $4, $5) RETURNING id`,
          [fila.plan_id, actor.id, `Participación ${datos.participacion}`, texto,
            JSON.stringify({ participacion: datos.participacion, apoyos, ...(comentario ? { comentario } : {}), ...(o ? { orientacionId: o.id } : {}) })],
        )
        await c.query('INSERT INTO evento_ficha (plan_id, autor, accion, detalle) VALUES ($1, $2, $3, $4)', [
          fila.plan_id, yo.nombreCorto, 'Registró una observación del aula', `Participación ${datos.participacion}.`,
        ])
        await auditar(c, { actorId: actor.id, accion: 'docente.observacion', ninoId, recurso: `registro:${r.rows[0]!.id}` })
        // Quien aprobó la orientación vigente; si no hay, la terapeuta responsable del niño o niña.
        const t = await c.query<{ nombre: string }>(
          `SELECT nombre_corto AS nombre FROM usuario
           WHERE id = coalesce((SELECT aprobada_por FROM orientacion_aula WHERE id = $1), nr_terapeuta_responsable($2))`,
          [o?.id ?? null, ninoId],
        )
        return { id: r.rows[0]!.id, terapeuta: t.rows[0]?.nombre ?? null }
      }),

    /** D05 — Observaciones que este docente envió al equipo. */
    observaciones: (actor: Actor) =>
      como(actor, async (c) => {
        await exigirDocente(c, actor, 'docente.observaciones')
        const r = await c.query<{ id: string; nino_id: string; inicial: string; fecha: Date; titulo: string; detalle: string }>(
          `SELECT r.id, n.id AS nino_id, n.inicial, r.fecha, r.titulo, r.detalle
           FROM registro r JOIN plan_terapeutico p ON p.id = r.plan_id JOIN nino n ON n.id = p.nino_id
           WHERE r.tipo = 'observacion_escolar' AND r.autor_id = $1
           ORDER BY r.fecha DESC`,
          [actor.id],
        )
        return r.rows.map((x) => ({ id: x.id, ninoId: x.nino_id, inicial: x.inicial, fecha: ts(x.fecha)!, titulo: x.titulo, detalle: x.detalle }))
      }),

    /** D08 — Mi cuenta. */
    cuenta: (actor: Actor) =>
      como(actor, async (c) => {
        const usuario = await exigirDocente(c, actor, 'docente.cuenta')
        return { usuario, notificaciones: await preferencias(c, actor.id) }
      }),

    guardarNotificaciones: (actor: Actor, n: { orientaciones: boolean }) =>
      como(actor, async (c) => {
        await exigirDocente(c, actor, 'docente.notificaciones')
        await c.query(
          `INSERT INTO preferencia_notificacion (usuario_id, datos) VALUES ($1, $2)
           ON CONFLICT (usuario_id) DO UPDATE SET datos = preferencia_notificacion.datos || EXCLUDED.datos, actualizado_en = now()`,
          [actor.id, JSON.stringify({ orientaciones: n.orientaciones })],
        )
        await auditar(c, { actorId: actor.id, accion: 'preferencias.guardar', detalle: { orientaciones: n.orientaciones } })
      }),
  }
}
