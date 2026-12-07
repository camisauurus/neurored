/**
 * Puerto de correo saliente. El enlace para crear o recuperar la contraseña solo existe en el correo
 * (en la base queda su hash), así que el adaptador es lo único que lo ve.
 *
 * - `consola` (desarrollo): escribe el correo en la salida estándar, para seguir el enlace a mano.
 * - `desactivado` (por omisión en producción mientras no haya un proveedor): no envía y avisa en el
 *   registro sin el contenido.
 */

export interface MensajeCorreo {
  para: string
  asunto: string
  texto: string
}

export interface Correo {
  enviar(m: MensajeCorreo): Promise<void>
}

export const correoConsola: Correo = {
  async enviar(m) {
    console.log(`\n[correo de desarrollo] Para: ${m.para}\nAsunto: ${m.asunto}\n\n${m.texto}\n`)
  },
}

export const correoDesactivado: Correo = {
  async enviar(m) {
    console.warn(`[correo] Envío desactivado (CORREO_MODO=desactivado): no se envió "${m.asunto}".`)
  },
}

/** Para pruebas: guarda lo enviado. */
export function correoEnMemoria(): Correo & { enviados: MensajeCorreo[] } {
  const enviados: MensajeCorreo[] = []
  return {
    enviados,
    async enviar(m) {
      enviados.push(m)
    },
  }
}
