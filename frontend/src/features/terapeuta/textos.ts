import type { ResultadoTarea } from '@/api/types'

/** "8 años" */
export const edad = (n: number) => `${n} ${n === 1 ? 'año' : 'años'}`

/** Escala GAS con signo: "+1", "0", "-1". */
export const gas = (n: number) => (n > 0 ? `+${n}` : String(n))

export const RESULTADO_CORTO: Record<ResultadoTarea, string> = {
  funciono: 'Funcionó',
  no_funciono: 'No funcionó',
  no_pude: 'No pudo hacerla',
}

/** Quita las marcas del glosario del texto original: "[[sedestación|sedestacion]]" → "sedestación". */
export const sinMarcas = (texto: string) => texto.replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, '$1')
