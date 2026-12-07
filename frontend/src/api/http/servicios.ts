import { noDisponible } from './cliente'

/** Las funciones de un módulo de servicios (sin sus constantes ni tipos). */
export type Servicios<M> = { [K in keyof M as M[K] extends (...a: never[]) => Promise<unknown> ? K : never]: M[K] }

/** Servicios que la API aún no ofrece: cada uno responde "no disponible" (error genérico en pantalla). */
export function sinApi<M>(modulo: string, nombres: readonly (keyof Servicios<M>)[]): Pick<Servicios<M>, (typeof nombres)[number]> {
  return Object.fromEntries(nombres.map((n) => [n, async () => noDisponible(`${modulo}.${String(n)}`)])) as never
}
