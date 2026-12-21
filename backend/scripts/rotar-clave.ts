import { fileURLToPath } from 'node:url'
import path from 'node:path'
import pg from 'pg'
import { estaCifrado, type Campo, type Cifrador } from '../src/modulos/cifrado/cifrado.ts'
import { almacenDisco, type Almacen } from '../src/modulos/documentos/almacen.ts'
import { cifradorDelEntorno } from './cifrar-existentes.ts'

/**
 * Rotación de la clave del cifrado por campo. Con la clave nueva en `CLAVE_CIFRADO` y la anterior en
 * `CLAVES_CIFRADO_ANTERIORES`, recifra con la nueva todo lo que aún está con una anterior, en una sola
 * transacción: si un valor no se descifra con ninguna clave, no cambia nada y se informa cuál (sin su
 * contenido). Se puede repetir: lo que ya está con la clave nueva no se toca. Al terminar sin
 * pendientes, la clave anterior se puede quitar del entorno.
 *
 * Con `revisar` solo cuenta lo pendiente, sin escribir.
 *
 * Los documentos subidos se recifran también: el título y el nombre en la base y el archivo en
 * `DOCUMENTOS_DIR` (se reescribe completo con la clave nueva). El archivo se escribe antes de confirmar;
 * si la transacción falla, queda con la clave nueva, que se sigue leyendo porque ambas claves están en
 * el entorno hasta terminar.
 */
export interface ResultadoRotacion {
  registros: number
  alertas: number
  documentos: number
}

export async function rotarClave(
  c: pg.ClientBase,
  cifrador: Cifrador,
  opciones: { revisar?: boolean; almacen?: Almacen } = {},
): Promise<ResultadoRotacion> {
  /** El valor con la clave actual, o null si ya lo está. Lanza si ninguna clave lo descifra. */
  const recifrar = (valor: string, campo: Campo, id: string): string | null => {
    if (!estaCifrado(valor)) return cifrador.cifrar(valor, campo) // texto plano anterior a db:cifrar
    if (cifrador.conClaveActual(valor, campo)) return null
    let texto: string
    try {
      texto = cifrador.descifrar(valor, campo)
    } catch {
      throw new Error(`${campo} de ${id}: no se descifra con ninguna clave. Revise CLAVES_CIFRADO_ANTERIORES; no se cambió nada.`)
    }
    return cifrador.cifrar(texto, campo)
  }

  await c.query('BEGIN')
  try {
    let registros = 0
    const regs = await c.query<{ id: string; titulo: string; detalle: string }>(
      "SELECT id, titulo, detalle FROM registro WHERE tipo = 'indicacion_salud' FOR UPDATE",
    )
    for (const r of regs.rows) {
      const titulo = recifrar(r.titulo, 'registro.titulo', r.id)
      const detalle = recifrar(r.detalle, 'registro.detalle', r.id)
      if (titulo === null && detalle === null) continue
      registros++
      if (!opciones.revisar) await c.query('UPDATE registro SET titulo = $2, detalle = $3 WHERE id = $1', [r.id, titulo ?? r.titulo, detalle ?? r.detalle])
    }

    let alertas = 0
    const filas = await c.query<{ id: string; indicacion: string }>(
      "SELECT id, conflicto->>'indicacion' AS indicacion FROM alerta WHERE conflicto ? 'indicacion' FOR UPDATE",
    )
    for (const a of filas.rows) {
      const indicacion = recifrar(a.indicacion, 'alerta.indicacion', a.id)
      if (indicacion === null) continue
      alertas++
      if (!opciones.revisar)
        await c.query("UPDATE alerta SET conflicto = jsonb_set(conflicto, '{indicacion}', to_jsonb($2::text)) WHERE id = $1", [a.id, indicacion])
    }

    let documentos = 0
    const docs = await c.query<{ id: string; ruta_objeto: string; titulo: string; nombre: string }>(
      "SELECT id, ruta_objeto, metadatos->>'titulo' AS titulo, metadatos->>'nombre' AS nombre FROM documento FOR UPDATE",
    )
    for (const d of docs.rows) {
      const titulo = recifrar(d.titulo, 'documento.titulo', d.id)
      const nombre = recifrar(d.nombre, 'documento.nombre', d.id)
      let archivo: Buffer | null = null
      if (opciones.almacen) {
        const actual = await opciones.almacen.leer(d.ruta_objeto)
        if (!cifrador.bytesConClaveActual(actual, `documento:${d.id}`)) {
          try {
            archivo = cifrador.cifrarBytes(cifrador.descifrarBytes(actual, `documento:${d.id}`), `documento:${d.id}`)
          } catch {
            throw new Error(`archivo del documento ${d.id}: no se descifra con ninguna clave. Revise CLAVES_CIFRADO_ANTERIORES; no se cambió nada.`)
          }
        }
      }
      if (titulo === null && nombre === null && archivo === null) continue
      documentos++
      if (opciones.revisar) continue
      if (archivo) await opciones.almacen!.guardar(d.ruta_objeto, archivo)
      await c.query(
        `UPDATE documento SET metadatos = metadatos || jsonb_build_object('titulo', $2::text, 'nombre', $3::text) WHERE id = $1`,
        [d.id, titulo ?? d.titulo, nombre ?? d.nombre],
      )
    }

    await c.query(opciones.revisar ? 'ROLLBACK' : 'COMMIT')
    return { registros, alertas, documentos }
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await import('dotenv/config')
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Falta DATABASE_URL (ver .env.example)')
  const revisar = process.argv.includes('--revisar')
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  try {
    const almacen = almacenDisco(process.env.DOCUMENTOS_DIR ?? './storage/documentos')
    const n = await rotarClave(c, cifradorDelEntorno(), { revisar, almacen })
    console.log(
      revisar
        ? `Con una clave anterior: ${n.registros} indicaciones de salud, ${n.alertas} alertas y ${n.documentos} documentos (no se cambió nada).`
        : `Recifrados con la clave actual: ${n.registros} indicaciones de salud, ${n.alertas} alertas y ${n.documentos} documentos.` +
            (process.env.CLAVES_CIFRADO_ANTERIORES ? ' Ya puede quitar CLAVES_CIFRADO_ANTERIORES del entorno.' : ''),
    )
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e))
    process.exitCode = 1
  } finally {
    await c.end()
  }
}
