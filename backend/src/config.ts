import 'dotenv/config'
import { z } from 'zod'

/** Configuración desde el entorno, validada al iniciar: una variable mal puesta detiene el arranque. */
const esquema = z.object({
  DATABASE_URL: z.string().startsWith('postgres'),
  JWT_SECRETO: z.string().min(32, 'JWT_SECRETO debe tener al menos 32 caracteres'),
  FRONTEND_ORIGEN: z.string().url().default('http://localhost:5173'),
  PORT: z.coerce.number().int().positive().default(3001),
  PRODUCCION: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
})

export type Config = z.infer<typeof esquema>

export function leerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = esquema.safeParse(env)
  if (!r.success) {
    const campos = r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')
    throw new Error(`Configuración inválida: ${campos}`)
  }
  return r.data
}
