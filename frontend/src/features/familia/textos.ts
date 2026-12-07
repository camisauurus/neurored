import type { ResultadoTarea } from '@/api/types'
import type { ChipTone } from '@/components/ui/Chip'

/** "Familia de T." */
export const familiaDe = (inicial: string) => `Familia de ${inicial}`

export const RESULTADO: Record<ResultadoTarea, { texto: string; tono: ChipTone }> = {
  funciono: { texto: 'Funcionó', tono: 'success' },
  no_funciono: { texto: 'No funcionó', tono: 'danger' },
  no_pude: { texto: 'No pude', tono: 'neutral' },
}

/** "1 minuto", "5 minutos" */
export const minutos = (n: number) => `${n} ${n === 1 ? 'minuto' : 'minutos'}`

/** Primera letra en mayúscula: "antes de las tareas" → "Antes de las tareas". */
export const mayuscula = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** Cierra la frase con punto sin duplicarlo cuando termina en una inicial ("de T."). */
export const conPunto = (s: string) => (s.endsWith('.') ? s : `${s}.`)
