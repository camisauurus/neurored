import pg from 'pg'

/**
 * Acceso a PostgreSQL. Todas las consultas van parametrizadas (nunca se concatena texto del usuario).
 *
 * `comoUsuario` abre una transacción con el rol `neurored_app` y el usuario en sesión
 * (`app.usuario_id`): así la seguridad a nivel de fila (002_seguridad_filas.sql) filtra cada
 * consulta aunque el código del servicio tenga un error. `comoSistema` es para lo que ocurre
 * antes de identificar a alguien (inicio de sesión, renovación) y toca solo tablas sin datos clínicos.
 */

export type Cliente = pg.PoolClient
export type Pool = pg.Pool

export function crearPool(url: string, alFallar: (e: Error) => void = (e) => console.error(`Base de datos: conexión inactiva perdida (${e.message})`)): Pool {
  const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 5_000 })
  // DEF-08: si la base corta una conexión inactiva (reinicio, red), pg emite 'error' en el pool;
  // sin este manejador el proceso termina. El pool descarta esa conexión y abre otra al pedirla.
  pool.on('error', alFallar)
  return pool
}

/** Comprueba que la base responda (para /api/estado); nunca lanza. */
export async function baseResponde(pool: Pool, esperaMs = 2_000): Promise<boolean> {
  let espera: NodeJS.Timeout | undefined
  try {
    const consulta = pool.query('SELECT 1').then(() => true)
    const plazo = new Promise<boolean>((r) => { espera = setTimeout(() => r(false), esperaMs) })
    return await Promise.race([consulta, plazo])
  } catch {
    return false
  } finally {
    clearTimeout(espera)
  }
}

/**
 * Responde con un error sin deshacer lo ya escrito en la transacción (por ejemplo, el intento
 * fallido de inicio de sesión o la revocación de una sesión reutilizada). Cualquier otra
 * excepción deshace todo.
 */
export class ConfirmarYLanzar extends Error {
  constructor(readonly causa: unknown) {
    super('confirmar y lanzar')
  }
}

async function enTransaccion<T>(pool: Pool, preparar: (c: Cliente) => Promise<void>, fn: (c: Cliente) => Promise<T>): Promise<T> {
  const c = await pool.connect()
  try {
    await c.query('BEGIN')
    await preparar(c)
    const r = await fn(c)
    await c.query('COMMIT')
    return r
  } catch (e) {
    if (e instanceof ConfirmarYLanzar) {
      await c.query('COMMIT')
      throw e.causa
    }
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}

export function comoUsuario<T>(pool: Pool, usuarioId: string, fn: (c: Cliente) => Promise<T>): Promise<T> {
  return enTransaccion(
    pool,
    async (c) => {
      await c.query('SET LOCAL ROLE neurored_app')
      await c.query("SELECT set_config('app.usuario_id', $1, true)", [usuarioId])
    },
    fn,
  )
}

export function comoSistema<T>(pool: Pool, fn: (c: Cliente) => Promise<T>): Promise<T> {
  return enTransaccion(
    pool,
    async (c) => {
      await c.query('SET LOCAL ROLE neurored_app')
    },
    fn,
  )
}
