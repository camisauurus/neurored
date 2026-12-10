import 'dotenv/config'
import pg from 'pg'
import { migrar } from './migrar.ts'
import { CLAVE_DEMO, sembrar } from './semilla.ts'

/**
 * Arranque del contenedor de la API (compose.yaml): aplica las migraciones pendientes y, con
 * `SEMBRAR=true`, carga los datos ficticios solo si la base aún no tiene usuarios. Así se puede
 * reiniciar el contenedor sin perder ni duplicar datos. `sembrar` se niega a correr en producción.
 */
const url = process.env.DATABASE_URL
if (!url) throw new Error('Falta DATABASE_URL')

await migrar(url)

if (process.env.SEMBRAR === 'true') {
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  const vacia = (await c.query('SELECT 1 FROM usuario LIMIT 1')).rowCount === 0
  await c.end()
  if (vacia) {
    await sembrar(url)
    console.log(`Datos ficticios cargados. Clave de todas las cuentas: ${CLAVE_DEMO}`)
  } else {
    console.log('La base ya tiene datos: no se vuelve a sembrar.')
  }
}
