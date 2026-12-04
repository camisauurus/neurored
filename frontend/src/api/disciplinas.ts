import type { Disciplina } from './types'

/**
 * Nombre y siglas de cada disciplina, como se muestran en la interfaz:
 * `sigla` acompaña a un nombre ("T.O. Daniela M.") y `corta` va en listas y etiquetas ("TO, Fono", "Sesión TO").
 */
export const DISCIPLINAS: Record<Disciplina, { nombre: string; sigla: string; corta: string }> = {
  terapia_ocupacional: { nombre: 'Terapia ocupacional', sigla: 'T.O.', corta: 'TO' },
  fonoaudiologia: { nombre: 'Fonoaudiología', sigla: 'Fono.', corta: 'Fono' },
  psicologia: { nombre: 'Psicología', sigla: 'Ps.', corta: 'Psicología' },
  neurociencias: { nombre: 'Neurociencias', sigla: 'Neuro.', corta: 'Neuro' },
  equinoterapia: { nombre: 'Equinoterapia', sigla: 'Equino.', corta: 'Equinoterapia' },
  psicopedagogia: { nombre: 'Psicopedagogía', sigla: 'Psicoped.', corta: 'Psicopedagogía' },
}
