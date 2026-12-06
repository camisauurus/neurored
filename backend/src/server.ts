import { construirApp } from './app.ts'
import { leerConfig } from './config.ts'
import { crearPool } from './db.ts'

const config = leerConfig()
const pool = crearPool(config.DATABASE_URL)
const app = construirApp(config, pool)

const cerrar = async () => {
  await app.close()
  await pool.end()
  process.exit(0)
}
process.on('SIGINT', cerrar)
process.on('SIGTERM', cerrar)

await app.listen({ port: config.PORT, host: '127.0.0.1' })
console.log(`API de NeuroRed en http://127.0.0.1:${config.PORT}`)
