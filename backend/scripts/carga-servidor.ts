import { construirApp } from '../src/app.ts'
import { crearPool } from '../src/db.ts'

/**
 * API de NeuroRed para la prueba de carga (scripts/carga.ts la lanza como proceso aparte, para que
 * el generador de carga no comparta el hilo con el servidor). Igual que la real, salvo los límites
 * por IP (general y de ingreso): todas las conexiones simuladas salen de la misma IP y, sin
 * subirlos, la prueba solo mediría respuestas 429. El límite de propuestas por usuario se mantiene.
 */
const url = process.env.CARGA_DATABASE_URL
const puerto = Number(process.env.CARGA_PUERTO)
if (!url || !puerto) throw new Error('Faltan CARGA_DATABASE_URL o CARGA_PUERTO')

const pool = crearPool(url)
const app = construirApp(
  { JWT_SECRETO: 'carga-'.repeat(8), FRONTEND_ORIGEN: 'http://localhost:5173', PRODUCCION: false, CORREO_MODO: 'desactivado' },
  pool,
  { limiteGeneralPorMinuto: 10_000_000, limiteAuthPorMinuto: 1_000_000 },
)
await app.listen({ port: puerto, host: '127.0.0.1' })
console.log(`listo ${puerto}`)
