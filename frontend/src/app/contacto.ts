/** Contacto de la fundación (ficticio mientras no exista el dato real). */
export const CORREO_FUNDACION = 'contacto@fundacion.test'
export const TELEFONO_FUNDACION = '+56 2 0000 0000'
export const HORARIO_FUNDACION = 'Lunes a viernes, 9:00 a 18:00'

/**
 * Canales para una urgencia (B17), como están en el Figma.
 * Números de referencia: confirmarlos con la fundación antes del piloto.
 */
export const CANALES_URGENCIA = [
  { nombre: 'Emergencias SAMU · 131', detalle: 'Si hay riesgo para la vida o la salud', tel: '131' },
  { nombre: 'Salud Responde · 600 360 7777', detalle: 'Orientación en salud, todos los días', tel: '6003607777' },
  { nombre: 'Línea de prevención del suicidio · *4141', detalle: 'Atención gratuita las 24 horas', tel: '*4141' },
  { nombre: 'Llamar a la fundación', detalle: HORARIO_FUNDACION, tel: TELEFONO_FUNDACION.replace(/\s/g, '') },
] as const
