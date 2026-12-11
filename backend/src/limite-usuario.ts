import { ApiError } from './errores.ts'

/**
 * Límite de solicitudes por usuario (ventana deslizante en memoria de esta instancia).
 * El límite general de @fastify/rate-limit cuenta por red, así que una persona podía gastar
 * el cupo de otra en la misma oficina (R3 del Informe 3); este cuenta por cuenta en sesión.
 * Se usa para lo que llama al Agente Analista (OWASP LLM10: consumo sin límite).
 */
export function crearLimitePorUsuario(max: number, ventanaMs = 60_000, ahora: () => number = Date.now) {
  const usos = new Map<string, number[]>()
  let ultimaLimpieza = ahora()

  function limpiar(t: number) {
    // Cada ventana se descartan las cuentas sin uso reciente, para que el mapa no crezca sin fin.
    if (t - ultimaLimpieza < ventanaMs) return
    ultimaLimpieza = t
    for (const [k, v] of usos) if (v.every((x) => t - x >= ventanaMs)) usos.delete(k)
  }

  return {
    /** Registra un uso o lanza `demasiadas_solicitudes` (429) con los segundos de espera. */
    consumir(usuarioId: string): void {
      const t = ahora()
      limpiar(t)
      const vigentes = (usos.get(usuarioId) ?? []).filter((x) => t - x < ventanaMs)
      if (vigentes.length >= max) {
        usos.set(usuarioId, vigentes)
        throw new ApiError('demasiadas_solicitudes', { reintentarEnS: Math.ceil((vigentes[0]! + ventanaMs - t) / 1000) })
      }
      vigentes.push(t)
      usos.set(usuarioId, vigentes)
    },
  }
}
