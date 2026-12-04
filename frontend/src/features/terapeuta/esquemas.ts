import { z } from 'zod'
import { MAX_PREGUNTA, MAX_RESPUESTA_SESION } from '@/api/client'

/** Registrar sesión (C07). */
export const sesionSchema = z.object({
  fecha: z.iso.date({ error: 'Elija la fecha de la sesión.' }),
  disciplina: z.enum(
    ['terapia_ocupacional', 'fonoaudiologia', 'psicologia', 'neurociencias', 'equinoterapia', 'psicopedagogia'],
    { error: 'Elija la disciplina.' },
  ),
  objetivoId: z.string().optional(),
  estrategiaId: z.string().optional(),
  respuesta: z
    .string()
    .trim()
    .min(1, 'Cuente cómo respondió el niño o niña.')
    .max(MAX_RESPUESTA_SESION, `Máximo ${MAX_RESPUESTA_SESION} caracteres.`),
  recomendacionCasa: z
    .string()
    .trim()
    .max(MAX_RESPUESTA_SESION, `Máximo ${MAX_RESPUESTA_SESION} caracteres.`)
    .optional()
    .transform((v) => v || undefined),
})

/** Pedir propuesta al Analista (C09). */
export const propuestaSchema = z.object({
  pregunta: z
    .string()
    .trim()
    .min(1, 'Escriba qué quiere revisar.')
    .max(MAX_PREGUNTA, `Máximo ${MAX_PREGUNTA} caracteres.`),
  fuentes: z.array(z.enum(['sesion', 'hogar', 'escuela', 'salud'])).min(1, 'Elija al menos una fuente.'),
})
