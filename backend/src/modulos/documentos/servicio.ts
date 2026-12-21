import { createHash, randomUUID } from 'node:crypto'
import { comoUsuario, ConfirmarYLanzar, type Cliente, type Pool } from '../../db.ts'
import { ApiError } from '../../errores.ts'
import { exigirAccesoNino, registrarDenegacion, type Actor } from '../acceso/repositorio.ts'
import { auditar } from '../auditoria/auditoria.ts'
import { fechaHoraLocal } from '../auth/usuarios.ts'
import type { Cifrador } from '../cifrado/cifrado.ts'
import type { NinoDto } from '../familia/permisos.ts'
import { COLS_NINO, ninoDto, type FilaNino } from '../terapeuta/dto.ts'
import { claveDocumento, type Almacen } from './almacen.ts'
import { MAX_TITULO_DOCUMENTO, nombreSeguro, validarPdf } from './archivo.ts'

/**
 * Documentos del caso (C21–C23): la terapeuta sube los informes en PDF de un niño o niña, los lista y
 * los descarga. Mismo contrato que `frontend/src/api/mock/terapeuta.ts`.
 *
 * - Solo la terapeuta con vínculo vigente y consentimiento activo. La seguridad por filas ya excluye
 *   la tabla `documento` para la familia, la escuela y salud (005, 006 y 007); aquí además se comprueba
 *   el rol y el acceso al niño o niña, y cada denegación queda en auditoría (PS-01).
 * - El archivo se guarda cifrado (AES-256-GCM, atado a su id) fuera de la base; el título y el nombre
 *   del archivo, que pueden nombrar un diagnóstico, se cifran en `metadatos`. La huella SHA-256 del
 *   original permite comprobar al descargar que nada cambió.
 * - No hay borrado (como el resto del plan): un documento equivocado se reemplaza subiendo otro.
 * - Los documentos aún no se fragmentan ni vectorizan (`estado = 'subido'`): ningún agente los lee.
 */

export interface DocumentoDto {
  id: string
  titulo: string
  nombre: string
  tamano: number
  subidoEn: string
  autor: string
}

export interface DatosDocumento {
  titulo: string
  nombre: string
  contenido: Buffer
}

interface Metadatos {
  titulo: string
  nombre: string
  tamano: number
  sha256: string
  tipo: 'application/pdf'
}

interface FilaDocumento {
  id: string
  metadatos: Metadatos
  subido_en: Date
  autor: string | null
}

const sinPermiso = () => new ConfirmarYLanzar(new ApiError('sin_permiso'))
const invalido = (motivo: string) => new ApiError('datos_invalidos', { motivo })

/** Título visible: una línea, sin caracteres de control, de 1 a 120 caracteres. */
export function tituloValido(titulo: string): string | null {
  const t = titulo.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
  return t.length >= 1 && t.length <= MAX_TITULO_DOCUMENTO ? t : null
}

export function crearServicioDocumentos(pool: Pool, cifrador: Cifrador, almacen: Almacen) {
  const como = <T>(actor: Actor, fn: (c: Cliente) => Promise<T>) => comoUsuario(pool, actor.id, fn)

  async function exigirTerapeuta(c: Cliente, actor: Actor, recurso: string): Promise<string> {
    if (actor.rol !== 'terapeuta') {
      await registrarDenegacion(c, actor.id, recurso, 'rol_sin_acceso', null)
      throw sinPermiso()
    }
    const r = await c.query<{ nombre: string }>('SELECT nombre FROM usuario WHERE id = $1', [actor.id])
    return r.rows[0]!.nombre
  }

  async function ninoYPlan(c: Cliente, actor: Actor, ninoId: string, recurso: string): Promise<{ nino: NinoDto; planId: string }> {
    await exigirAccesoNino(c, actor, ninoId, recurso)
    const r = await c.query<FilaNino & { plan_id: string }>(
      `SELECT p.id AS plan_id, ${COLS_NINO} FROM plan_terapeutico p JOIN nino n ON n.id = p.nino_id WHERE n.id = $1`,
      [ninoId],
    )
    const f = r.rows[0]
    if (!f) throw sinPermiso()
    return { nino: ninoDto(f), planId: f.plan_id }
  }

  const dto = (f: FilaDocumento): DocumentoDto => ({
    id: f.id,
    titulo: cifrador.descifrar(f.metadatos.titulo, 'documento.titulo'),
    nombre: cifrador.descifrar(f.metadatos.nombre, 'documento.nombre'),
    tamano: f.metadatos.tamano,
    subidoEn: fechaHoraLocal(f.subido_en),
    autor: f.autor ?? 'Equipo',
  })

  return {
    listar: (actor: Actor, ninoId: string): Promise<{ nino: NinoDto; documentos: DocumentoDto[] }> =>
      como(actor, async (c) => {
        const recurso = `nino:${ninoId}:documentos`
        await exigirTerapeuta(c, actor, recurso)
        const { nino } = await ninoYPlan(c, actor, ninoId, recurso)
        const r = await c.query<FilaDocumento>(
          `SELECT d.id, d.metadatos, d.subido_en, u.nombre_corto AS autor
           FROM documento d LEFT JOIN usuario u ON u.id = d.subido_por
           WHERE d.nino_id = $1 ORDER BY d.subido_en DESC, d.id LIMIT 200`,
          [ninoId],
        )
        return { nino, documentos: r.rows.map(dto) }
      }),

    subir: async (actor: Actor, ninoId: string, datos: DatosDocumento): Promise<DocumentoDto> => {
      const titulo = tituloValido(datos.titulo)
      if (!titulo) throw invalido('titulo')
      const motivo = validarPdf(datos.contenido)
      if (motivo) throw invalido(motivo)
      const nombre = nombreSeguro(datos.nombre)
      const id = randomUUID()
      const clave = claveDocumento(id)
      let guardado = false
      try {
        return await como(actor, async (c) => {
          const recurso = `nino:${ninoId}:documentos`
          const autor = await exigirTerapeuta(c, actor, recurso)
          const { planId } = await ninoYPlan(c, actor, ninoId, recurso)
          const metadatos: Metadatos = {
            titulo: cifrador.cifrar(titulo, 'documento.titulo'),
            nombre: cifrador.cifrar(nombre, 'documento.nombre'),
            tamano: datos.contenido.length,
            sha256: createHash('sha256').update(datos.contenido).digest('hex'),
            tipo: 'application/pdf',
          }
          const r = await c.query<{ subido_en: Date }>(
            `INSERT INTO documento (id, nino_id, ruta_objeto, metadatos, subido_por)
             VALUES ($1, $2, $3, $4, $5) RETURNING subido_en`,
            [id, ninoId, clave, JSON.stringify(metadatos), actor.id],
          )
          // El historial lo ve todo el equipo: sin el título, que puede nombrar un diagnóstico.
          await c.query('INSERT INTO evento_ficha (plan_id, autor, accion, detalle) VALUES ($1, $2, $3, $4)', [
            planId,
            autor,
            'Subió un documento',
            `PDF de ${Math.max(1, Math.round(datos.contenido.length / 1024))} KB.`,
          ])
          await auditar(c, { actorId: actor.id, accion: 'documento.subir', ninoId, recurso: `documento:${id}`, detalle: { tamano: metadatos.tamano } })
          // Último paso dentro de la transacción: si el disco falla, no queda la fila sin archivo.
          await almacen.guardar(clave, cifrador.cifrarBytes(datos.contenido, `documento:${id}`))
          guardado = true
          const n = await c.query<{ nombre_corto: string }>('SELECT nombre_corto FROM usuario WHERE id = $1', [actor.id])
          return { id, titulo, nombre, tamano: metadatos.tamano, subidoEn: fechaHoraLocal(r.rows[0]!.subido_en), autor: n.rows[0]!.nombre_corto }
        })
      } catch (e) {
        // Si la transacción no se confirmó, el archivo ya escrito no debe quedar huérfano.
        if (guardado) await almacen.borrar(clave).catch(() => {})
        throw e
      }
    },

    descargar: (actor: Actor, id: string): Promise<{ nombre: string; contenido: Buffer }> =>
      como(actor, async (c) => {
        const recurso = `documento:${id}`
        await exigirTerapeuta(c, actor, recurso)
        const r = await c.query<{ nino_id: string; ruta_objeto: string; metadatos: Metadatos }>(
          'SELECT nino_id, ruta_objeto, metadatos FROM documento WHERE id = $1',
          [id],
        )
        const f = r.rows[0]
        if (!f) {
          // Ajeno o inexistente responden igual: no se revela si existe.
          await registrarDenegacion(c, actor.id, recurso, 'recurso_ajeno_o_inexistente', null)
          throw sinPermiso()
        }
        await exigirAccesoNino(c, actor, f.nino_id, recurso)
        const contenido = cifrador.descifrarBytes(await almacen.leer(f.ruta_objeto), `documento:${id}`)
        if (createHash('sha256').update(contenido).digest('hex') !== f.metadatos.sha256) throw new Error(`documento ${id}: la huella no coincide`)
        await auditar(c, { actorId: actor.id, accion: 'documento.descargar', ninoId: f.nino_id, recurso })
        return { nombre: cifrador.descifrar(f.metadatos.nombre, 'documento.nombre'), contenido }
      }),
  }
}

export type ServicioDocumentos = ReturnType<typeof crearServicioDocumentos>
