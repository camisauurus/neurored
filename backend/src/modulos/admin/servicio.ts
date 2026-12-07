import { comoUsuario, ConfirmarYLanzar, type Cliente, type Pool } from '../../db.ts'
import { ApiError } from '../../errores.ts'
import { registrarDenegacion, type Actor } from '../acceso/repositorio.ts'
import { auditar } from '../auditoria/auditoria.ts'
import type { ServicioCuenta } from '../auth/cuenta.ts'
import { hashClave, tokenAleatorio } from '../auth/credenciales.ts'
import { aDto, fechaHoraLocal, hoyLocal, usuarioPorId, type UsuarioDto } from '../auth/usuarios.ts'
import { DISCIPLINAS } from '../terapeuta/dto.ts'

/**
 * Administración de la fundación (F01–F07): indicadores agregados del impacto y gestión de las
 * cuentas del equipo. Administración nunca recibe datos clínicos individuales: los indicadores
 * salen ya sumados de `nr_impacto` (008_admin.sql), que oculta las cifras de todo grupo de menos de
 * 5 familias, y la carga de cada terapeuta es solo una cantidad (`nr_equipo_a_cargo`).
 */

export const PERIODOS_IMPACTO = ['mes', 'trimestre', 'anio'] as const
export type PeriodoImpacto = (typeof PERIODOS_IMPACTO)[number]
export const MINIMO_GRUPO = 5
export const META_TAREAS_PCT = 50
/** Cambio promedio en la carga (escala 1 a 5) desde el que se informa que aumentó o disminuyó. */
export const UMBRAL_CARGA = 0.25

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MESES_PERIODO: Record<PeriodoImpacto, number> = { mes: 1, trimestre: 3, anio: 12 }
const MESES_SERIE: Record<PeriodoImpacto, number> = { mes: 5, trimestre: 5, anio: 12 }

export interface Kpis {
  familias: number
  tareasPct: number
  comprension: number
  gasPct: number
  carga: 'Sin aumento' | 'Aumentó' | 'Disminuyó'
  planesCoordinadosPct: number
}

interface FilaImpacto {
  grupo: string
  disciplinas: string[]
  familias: number
  tareas_pct: number | null
  comprension: string | null
  gas_pct: number | null
  carga_delta: string | null
  planes_coordinados_pct: number | null
}

export interface FilaEquipo {
  id: string
  nombre: string
  iniciales: string
  email: string
  disciplina?: string
  ninos: number
  dosPasos: 'activa' | 'pendiente'
  activo: boolean
  ultimoIngreso?: string
}

const sinPermiso = () => new ConfirmarYLanzar(new ApiError('sin_permiso'))
const noEncontrado = () => new ApiError('no_encontrado')

/** Primer y último día del mes `atras` meses antes del actual (1 = el último mes cerrado). */
function mes(hoy: string, atras: number): { desde: string; hasta: string; indice: number; anio: number } {
  const [a, m] = hoy.split('-').map(Number) as [number, number]
  const total = a * 12 + (m - 1) - atras
  const anio = Math.floor(total / 12)
  const indice = total % 12
  const ultimo = new Date(Date.UTC(anio, indice + 1, 0)).getUTCDate()
  const mm = String(indice + 1).padStart(2, '0')
  return { desde: `${anio}-${mm}-01`, hasta: `${anio}-${mm}-${String(ultimo).padStart(2, '0')}`, indice, anio }
}

/** Como el resto del equipo: "Lucía Ferrer" → "Lucía F." (el nombre completo solo lo ve administración). */
export function nombreCorto(nombre: string): string {
  const p = nombre.split(/\s+/).filter(Boolean)
  return p.length < 2 ? (p[0] ?? '') : `${p[0]} ${p[p.length - 1]![0]!.toUpperCase()}.`
}

function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
}

function aKpis(f: FilaImpacto | undefined): Kpis {
  const delta = f?.carga_delta == null ? 0 : Number(f.carga_delta)
  return {
    familias: f?.familias ?? 0,
    tareasPct: f?.tareas_pct ?? 0,
    comprension: f?.comprension == null ? 0 : Number(f.comprension),
    gasPct: f?.gas_pct ?? 0,
    carga: delta > UMBRAL_CARGA ? 'Aumentó' : delta < -UMBRAL_CARGA ? 'Disminuyó' : 'Sin aumento',
    planesCoordinadosPct: f?.planes_coordinados_pct ?? 0,
  }
}

/** Un grupo con indicadores: 5 o más familias (la función ya los omite si son menos). */
const conCifras = (f: FilaImpacto) => f.familias >= MINIMO_GRUPO && f.tareas_pct !== null

export function crearServicioAdmin(pool: Pool, cuentas: ServicioCuenta) {
  async function exigirAdmin(c: Cliente, actor: Actor, recurso: string): Promise<UsuarioDto> {
    if (actor.rol !== 'admin') {
      await registrarDenegacion(c, actor.id, recurso, 'rol_sin_acceso', null)
      throw sinPermiso()
    }
    return aDto((await usuarioPorId(c, actor.id))!)
  }

  function periodo(p: PeriodoImpacto, hoy = hoyLocal()) {
    const ultimo = mes(hoy, 1)
    return { desde: mes(hoy, MESES_PERIODO[p]).desde, hasta: ultimo.hasta, nombre: `${MESES[ultimo.indice]} ${ultimo.anio}` }
  }

  async function impactoEntre(c: Cliente, desde: string, hasta: string): Promise<FilaImpacto[]> {
    return (await c.query<FilaImpacto>('SELECT * FROM nr_impacto($1, $2)', [desde, hasta])).rows
  }

  /** Terapeuta de la fundación del admin, o "no encontrado". */
  async function terapeutaDe(c: Cliente, id: string): Promise<FilaEquipo> {
    const fila = (await equipoFilas(c)).find((f) => f.id === id)
    if (!fila) throw noEncontrado()
    return fila
  }

  async function equipoFilas(c: Cliente): Promise<FilaEquipo[]> {
    const r = await c.query<{
      id: string; nombre: string; iniciales: string; email: string; disciplina: string | null
      totp: boolean; activo: boolean; ultimo_ingreso: Date | null; ninos: number
    }>(
      `SELECT u.id, u.nombre, u.iniciales, u.email, u.disciplina::text AS disciplina, u.totp_secreto IS NOT NULL AS totp,
         u.activo, u.ultimo_ingreso, coalesce(e.ninos, 0) AS ninos
       FROM usuario u
       LEFT JOIN nr_equipo_a_cargo() e ON e.terapeuta_id = u.id
       WHERE u.rol = 'terapeuta' AND u.fundacion_id = nr_fundacion_admin()`,
    )
    return r.rows
      .map((u) => {
        const f: FilaEquipo = {
          id: u.id,
          nombre: u.nombre,
          iniciales: u.iniciales,
          email: u.email,
          ninos: u.ninos,
          dosPasos: u.totp ? 'activa' : 'pendiente',
          activo: u.activo,
        }
        if (u.disciplina) f.disciplina = u.disciplina
        if (u.ultimo_ingreso) f.ultimoIngreso = fechaHoraLocal(u.ultimo_ingreso)
        return f
      })
      .sort((a, b) => Number(b.activo) - Number(a.activo) || b.ninos - a.ninos || a.nombre.localeCompare(b.nombre, 'es'))
  }

  return {
    /** F01 — Impacto de la fundación en el periodo (último mes cerrado, trimestre o año). */
    impacto(actor: Actor, p: PeriodoImpacto) {
      return comoUsuario(pool, actor.id, async (c) => {
        await exigirAdmin(c, actor, 'admin.impacto')
        const hoy = hoyLocal()
        const per = periodo(p, hoy)
        const filas = await impactoEntre(c, per.desde, per.hasta)
        const total = filas.find((f) => f.grupo === 'total')

        const serie: { etiqueta: string; pct: number | null }[] = []
        const n = MESES_SERIE[p]
        for (let atras = n; atras >= 1; atras--) {
          const m = mes(hoy, atras)
          const t = (await impactoEntre(c, m.desde, m.hasta)).find((f) => f.grupo === 'total')
          const nombre = MESES[m.indice]!
          serie.push({
            etiqueta: n > 6 ? nombre[0]!.toUpperCase() : `${nombre[0]!.toUpperCase()}${nombre.slice(1, 3)}`,
            // Sin tareas esperadas ese mes no hay porcentaje: no es un 0 %.
            pct: t?.tareas_pct ?? null,
          })
        }

        const disciplinas: { id: string; nombre: string; familias: number; avancePct: number | null }[] = filas
          .filter((f) => f.grupo !== 'total' && f.grupo !== 'otras')
          .sort((a, b) => b.familias - a.familias)
          .map((f) => ({ id: f.grupo, nombre: DISCIPLINAS[f.grupo]?.nombre ?? f.grupo, familias: f.familias, avancePct: f.gas_pct }))
        const otras = filas.find((f) => f.grupo === 'otras')
        if (otras) disciplinas.push({ id: 'otras', nombre: `Otras (grupos < ${MINIMO_GRUPO})`, familias: otras.familias, avancePct: null })

        await auditar(c, { actorId: actor.id, accion: 'admin.impacto', detalle: { periodo: p } })
        return { mes: per.nombre, kpis: aKpis(total), serie, meta: META_TAREAS_PCT, disciplinas }
      })
    },

    /** F01 por disciplina; F02 si el grupo tiene menos de 5 familias (sin cifras). */
    impactoDisciplina(actor: Actor, id: string, p: PeriodoImpacto) {
      return comoUsuario(pool, actor.id, async (c) => {
        await exigirAdmin(c, actor, 'admin.impacto')
        const per = periodo(p)
        const filas = await impactoEntre(c, per.desde, per.hasta)
        const otras = filas.find((f) => f.grupo === 'otras')
        if (id === 'otras') {
          if (!otras) throw noEncontrado()
          if (!conCifras(otras)) return { tipo: 'agrupada' as const, nombre: 'Otras disciplinas', mes: per.nombre }
          return {
            tipo: 'otras' as const,
            nombre: 'Otras disciplinas',
            mes: per.nombre,
            kpis: aKpis(otras),
            incluye: otras.disciplinas.map((d) => ({ id: d, nombre: DISCIPLINAS[d]?.nombre ?? d })),
          }
        }
        const nombre = DISCIPLINAS[id]?.nombre
        if (!nombre) throw noEncontrado()
        const grupo = filas.find((f) => f.grupo === id)
        if (grupo) return { tipo: 'disciplina' as const, nombre, mes: per.nombre, kpis: aKpis(grupo) }
        if (otras?.disciplinas.includes(id)) return { tipo: 'agrupada' as const, nombre, mes: per.nombre }
        throw noEncontrado()
      })
    },

    /** F03 — Reporte del último mes cerrado. */
    reporte(actor: Actor) {
      return comoUsuario(pool, actor.id, async (c) => {
        await exigirAdmin(c, actor, 'admin.reporte')
        const per = periodo('mes')
        const total = (await impactoEntre(c, per.desde, per.hasta)).find((f) => f.grupo === 'total')
        await auditar(c, { actorId: actor.id, accion: 'admin.reporte', detalle: { mes: per.desde.slice(0, 7) } })
        return { mes: per.nombre, kpis: aKpis(total) }
      })
    },

    /** F04 — Equipo de terapeutas. */
    equipo(actor: Actor) {
      return comoUsuario(pool, actor.id, async (c) => {
        await exigirAdmin(c, actor, 'admin.equipo')
        const filas = await equipoFilas(c)
        return {
          filas,
          disciplinas: new Set(filas.map((f) => f.disciplina).filter(Boolean)).size,
        }
      })
    },

    /** F06 — Detalle de una cuenta del equipo. */
    cuentaEquipo(actor: Actor, id: string) {
      return comoUsuario(pool, actor.id, async (c) => {
        await exigirAdmin(c, actor, 'admin.equipo')
        return terapeutaDe(c, id)
      })
    },

    /**
     * F05 — Crea la cuenta de una terapeuta, sin contraseña utilizable: le llega un correo con el
     * enlace para crearla y configurar la verificación en 2 pasos.
     */
    async crearTerapeuta(actor: Actor, d: { nombre: string; email: string; disciplina: string }) {
      const nombre = d.nombre.trim().replace(/\s+/g, ' ')
      const email = d.email.trim().toLowerCase()
      // Clave aleatoria que nadie conoce: hasta usar el enlace, la cuenta no puede ingresar.
      const hash = await hashClave(tokenAleatorio())
      const creada = await comoUsuario(pool, actor.id, async (c) => {
        await exigirAdmin(c, actor, 'admin.crear_terapeuta')
        const existe = await c.query('SELECT 1 FROM usuario WHERE email = $1', [email])
        if (existe.rowCount) throw new ApiError('correo_en_uso')
        const id = (
          await c.query<{ id: string }>(
            `INSERT INTO usuario (fundacion_id, rol, email, clave_hash, nombre, nombre_corto, iniciales, disciplina, requiere_2_pasos)
             VALUES (nr_fundacion_admin(), 'terapeuta', $1, $2, $3, $6, $4, $5, true) RETURNING id`,
            [email, hash, nombre, iniciales(nombre), d.disciplina, nombreCorto(nombre)],
          )
        ).rows[0]!.id
        const token = await cuentas.crearEnlace(c, id, 'invitacion')
        await auditar(c, { actorId: actor.id, accion: 'cuenta.crear', recurso: id, detalle: { rol: 'terapeuta', disciplina: d.disciplina } })
        return { id, token }
      })
      await cuentas.enviarEnlace(email, nombre, 'invitacion', creada.token)
      return { id: creada.id }
    },

    cambiarDisciplina(actor: Actor, id: string, disciplina: string) {
      return comoUsuario(pool, actor.id, async (c) => {
        await exigirAdmin(c, actor, 'admin.equipo')
        const antes = await terapeutaDe(c, id)
        await c.query('UPDATE usuario SET disciplina = $1 WHERE id = $2', [disciplina, id])
        await auditar(c, { actorId: actor.id, accion: 'cuenta.disciplina', recurso: id, detalle: { antes: antes.disciplina, despues: disciplina } })
      })
    },

    /** Desactivar impide ingresar y cierra sus sesiones; los planes y registros se conservan. */
    cambiarEstado(actor: Actor, id: string, activo: boolean) {
      return comoUsuario(pool, actor.id, async (c) => {
        await exigirAdmin(c, actor, 'admin.equipo')
        await terapeutaDe(c, id)
        await c.query('UPDATE usuario SET activo = $1 WHERE id = $2', [activo, id])
        if (!activo) await c.query('UPDATE sesion_auth SET revocada_en = now() WHERE usuario_id = $1 AND revocada_en IS NULL', [id])
        await auditar(c, { actorId: actor.id, accion: activo ? 'cuenta.activar' : 'cuenta.desactivar', recurso: id })
      })
    },

    /** F07 — Mi cuenta. */
    cuenta(actor: Actor) {
      return comoUsuario(pool, actor.id, async (c) => ({ usuario: await exigirAdmin(c, actor, 'admin.cuenta') }))
    },
  }
}

export type ServicioAdmin = ReturnType<typeof crearServicioAdmin>
