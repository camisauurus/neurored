import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import pg from 'pg'

/**
 * Aplica en orden las migraciones de `db/migraciones` que aún no se aplicaron.
 * `--reset` borra y recrea el esquema (solo para desarrollo y pruebas: se niega en producción).
 * `hasta` (solo para la prueba de carga) se detiene en esa migración, para medir el antes y el después.
 */
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migraciones')

export async function migrar(url: string, opciones: { reset?: boolean; silencioso?: boolean; hasta?: string } = {}): Promise<string[]> {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  const log = (m: string) => !opciones.silencioso && console.log(m)
  try {
    if (opciones.reset) {
      if (process.env.PRODUCCION === 'true') throw new Error('--reset no se permite en producción')
      await c.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;')
      log('Esquema reiniciado.')
    }
    await c.query('CREATE TABLE IF NOT EXISTS migracion (nombre text PRIMARY KEY, aplicada_en timestamptz NOT NULL DEFAULT now())')
    const hechas = new Set((await c.query<{ nombre: string }>('SELECT nombre FROM migracion')).rows.map((r) => r.nombre))
    const archivos = (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort()
    const aplicadas: string[] = []
    for (const f of archivos) {
      if (hechas.has(f)) continue
      if (opciones.hasta && f > opciones.hasta) break
      const sql = await readFile(path.join(DIR, f), 'utf8')
      await c.query('BEGIN')
      try {
        await c.query(sql)
        await c.query('INSERT INTO migracion (nombre) VALUES ($1)', [f])
        await c.query('COMMIT')
      } catch (e) {
        await c.query('ROLLBACK')
        throw new Error(`Falló ${f}: ${(e as Error).message}`)
      }
      aplicadas.push(f)
      log(`Aplicada ${f}`)
    }
    if (aplicadas.length === 0) log('No hay migraciones pendientes.')
    return aplicadas
  } finally {
    await c.end()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await import('dotenv/config')
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Falta DATABASE_URL (ver .env.example)')
  await migrar(url, { reset: process.argv.includes('--reset') })
}
