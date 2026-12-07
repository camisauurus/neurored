/** Las funciones de un módulo de servicios (sin sus constantes ni tipos). */
export type Servicios<M> = { [K in keyof M as M[K] extends (...a: never[]) => Promise<unknown> ? K : never]: M[K] }
