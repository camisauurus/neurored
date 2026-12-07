import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

/**
 * Cifrado por campo (AES-256-GCM) de los datos de salud: el título y el detalle de cada indicación
 * de salud, que pueden nombrar medicación o diagnósticos, y la copia del texto que lleva la alerta
 * de conflicto. Una copia de la base o un respaldo filtrado no los deja leer sin la clave, que vive
 * solo en el entorno del servidor (`CLAVE_CIFRADO`), nunca en la base.
 *
 * Formato: `nrc1:` + base64(iv de 12 bytes | etiqueta de 16 bytes | texto cifrado). El nombre del
 * campo va como dato asociado (AAD): un valor copiado a otro campo no se descifra. El prefijo
 * versiona el formato y la clave, para poder rotarla más adelante.
 */

export const PREFIJO = 'nrc1:'

/** Campos cifrados. Cada uno es el dato asociado de su cifrado. */
export type Campo = 'registro.titulo' | 'registro.detalle' | 'alerta.indicacion'

/**
 * Clave solo para desarrollo y pruebas (datos ficticios). En producción `CLAVE_CIFRADO` es
 * obligatoria (`config.ts`), así que esta nunca protege datos reales.
 */
export const CLAVE_DESARROLLO = 'bmV1cm9yZWQtZGVzYXJyb2xsby1zb2xvLWZpY3RpY2k='

export interface Cifrador {
  cifrar(texto: string, campo: Campo): string
  /** Descifra un valor con prefijo. Lanza si la clave no corresponde o el valor fue alterado. */
  descifrar(valor: string, campo: Campo): string
}

export const estaCifrado = (valor: string) => valor.startsWith(PREFIJO)

/** La clave es de 32 bytes en base64 (`openssl rand -base64 32`). */
export function claveValida(base64: string): boolean {
  return /^[A-Za-z0-9+/]+={0,2}$/.test(base64) && Buffer.from(base64, 'base64').length === 32
}

export function crearCifrador(claveBase64: string): Cifrador {
  if (!claveValida(claveBase64)) throw new Error('CLAVE_CIFRADO debe ser de 32 bytes en base64 (openssl rand -base64 32)')
  const clave = Buffer.from(claveBase64, 'base64')

  return {
    cifrar(texto, campo) {
      const iv = randomBytes(12)
      const c = createCipheriv('aes-256-gcm', clave, iv)
      c.setAAD(Buffer.from(campo))
      const cuerpo = Buffer.concat([c.update(texto, 'utf8'), c.final()])
      return PREFIJO + Buffer.concat([iv, c.getAuthTag(), cuerpo]).toString('base64')
    },

    descifrar(valor, campo) {
      if (!estaCifrado(valor)) throw new Error(`${campo}: el valor no está cifrado`)
      const datos = Buffer.from(valor.slice(PREFIJO.length), 'base64')
      if (datos.length < 28) throw new Error(`${campo}: valor cifrado inválido`)
      const d = createDecipheriv('aes-256-gcm', clave, datos.subarray(0, 12))
      d.setAAD(Buffer.from(campo))
      d.setAuthTag(datos.subarray(12, 28))
      return Buffer.concat([d.update(datos.subarray(28)), d.final()]).toString('utf8')
    },
  }
}
