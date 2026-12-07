import { z } from 'zod'
import { MAX_DUDA, MAX_OBSERVACION } from '@/api/client'

/** Registro de una tarea para la casa (B06–B07). El mismo esquema que valida el backend (Informe 2). */
export const registroTareaSchema = z.object({
  resultado: z.enum(['funciono', 'no_funciono', 'no_pude']),
  observacion: z
    .string()
    .trim()
    .max(MAX_OBSERVACION, `Escriba ${MAX_OBSERVACION} caracteres como máximo.`)
    .optional()
    .transform((v) => v || undefined),
})

export type RegistroTareaForm = z.input<typeof registroTareaSchema>

/** Duda para la terapeuta (B18). */
export const dudaSchema = z.object({
  tema: z.enum(['tarea', 'informe', 'otro']),
  texto: z
    .string()
    .trim()
    .min(1, 'Escriba su duda.')
    .max(MAX_DUDA, `Escriba ${MAX_DUDA} caracteres como máximo.`),
})
