import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

/**
 * Cifrado por campo (AES-256-GCM) de los datos de salud: el título y el detalle de cada indicación
 * de salud, que pueden nombrar medicación o diagnósticos, y la copia del texto que lleva la alerta
 * de conflicto. Una copia de la base o un respaldo filtrado no los deja leer sin la clave, que vive
 * solo en el entorno del servidor (`CLAVE_CIFRADO`), nunca en la base.
 *
 * Formato: `nrc1:` + base64(iv de 12 bytes | etiqueta de 16 bytes | texto cifrado). El nombre del
 * campo va como dato asociado (AAD): un valor copiado a otro campo no se descifra. El prefijo
 * versiona el formato.
 *
 * Rotación de la clave: se agrega la clave nueva en `CLAVE_CIFRADO` y la anterior en
 * `CLAVES_CIFRADO_ANTERIORES`. Desde ese momento todo lo nuevo se cifra con la nueva y lo antiguo se
 * sigue leyendo (AES-GCM autentica: una clave que no corresponde falla, nunca entrega basura).
 * Después `npm run db:rotar-clave` recifra lo antiguo con la nueva y la anterior se puede retirar.
 *
 * Los documentos subidos (PDF) se cifran completos con `cifrarBytes`: `NRA1` + iv | etiqueta | datos,
 * con el id del documento como dato asociado, así un archivo no se puede cambiar por el de otra fila.
 */

export const PREFIJO = 'nrc1:'

/** Campos cifrados. Cada uno es el dato asociado de su cifrado. */
export type Campo = 'registro.titulo' | 'registro.detalle' | 'alerta.indicacion' | 'documento.titulo' | 'documento.nombre'

/** Cabecera del formato de los archivos cifrados (versión 1). */
export const CABECERA_ARCHIVO = Buffer.from('NRA1')

/**
 * Clave solo para desarrollo y pruebas (datos ficticios). En producción `CLAVE_CIFRADO` es
 * obligatoria (`config.ts`), así que esta nunca protege datos reales.
 */
export const CLAVE_DESARROLLO = 'bmV1cm9yZWQtZGVzYXJyb2xsby1zb2xvLWZpY3RpY2k='

export interface Cifrador {
  /** Cifra siempre con la clave actual. */
  cifrar(texto: string, campo: Campo): string
  /** Descifra un valor con prefijo, con la clave actual o una anterior. Lanza si ninguna corresponde o el valor fue alterado. */
  descifrar(valor: string, campo: Campo): string
  /** Si el valor está cifrado con la clave actual (si no, hay que recifrarlo al rotar). */
  conClaveActual(valor: string, campo: Campo): boolean
  /** Cifra un archivo completo; `asociado` (p. ej. `documento:<id>`) lo ata a su fila. */
  cifrarBytes(datos: Buffer, asociado: string): Buffer
  /** Descifra un archivo con la clave actual o una anterior. Lanza si fue alterado o el dato asociado no corresponde. */
  descifrarBytes(datos: Buffer, asociado: string): Buffer
  /** Si el archivo está cifrado con la clave actual. */
  bytesConClaveActual(datos: Buffer, asociado: string): boolean
}

export const estaCifrado = (valor: string) => valor.startsWith(PREFIJO)

/** La clave es de 32 bytes en base64 (`openssl rand -base64 32`). */
export function claveValida(base64: string): boolean {
  return /^[A-Za-z0-9+/]+={0,2}$/.test(base64) && Buffer.from(base64, 'base64').length === 32
}

/** `CLAVES_CIFRADO_ANTERIORES`: claves separadas por comas (vacío = ninguna). */
export const listaClaves = (valor: string | undefined) =>
  (valor ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean)

function descifrarCon(clave: Buffer, valor: string, campo: Campo): string {
  if (!estaCifrado(valor)) throw new Error(`${campo}: el valor no está cifrado`)
  const datos = Buffer.from(valor.slice(PREFIJO.length), 'base64')
  if (datos.length < 28) throw new Error(`${campo}: valor cifrado inválido`)
  const d = createDecipheriv('aes-256-gcm', clave, datos.subarray(0, 12))
  d.setAAD(Buffer.from(campo))
  d.setAuthTag(datos.subarray(12, 28))
  return Buffer.concat([d.update(datos.subarray(28)), d.final()]).toString('utf8')
}

function descifrarBytesCon(clave: Buffer, datos: Buffer, asociado: string): Buffer {
  if (datos.length < 32 || !datos.subarray(0, 4).equals(CABECERA_ARCHIVO)) throw new Error('archivo cifrado inválido')
  const d = createDecipheriv('aes-256-gcm', clave, datos.subarray(4, 16))
  d.setAAD(Buffer.from(asociado))
  d.setAuthTag(datos.subarray(16, 32))
  return Buffer.concat([d.update(datos.subarray(32)), d.final()])
}

export function crearCifrador(claveBase64: string, anteriores: string[] = []): Cifrador {
  if (!claveValida(claveBase64)) throw new Error('CLAVE_CIFRADO debe ser de 32 bytes en base64 (openssl rand -base64 32)')
  if (!anteriores.every(claveValida)) throw new Error('CLAVES_CIFRADO_ANTERIORES: cada clave debe ser de 32 bytes en base64')
  const clave = Buffer.from(claveBase64, 'base64')
  const viejas = anteriores.map((k) => Buffer.from(k, 'base64')).filter((k) => !k.equals(clave))

  return {
    cifrar(texto, campo) {
      const iv = randomBytes(12)
      const c = createCipheriv('aes-256-gcm', clave, iv)
      c.setAAD(Buffer.from(campo))
      const cuerpo = Buffer.concat([c.update(texto, 'utf8'), c.final()])
      return PREFIJO + Buffer.concat([iv, c.getAuthTag(), cuerpo]).toString('base64')
    },

    descifrar(valor, campo) {
      try {
        return descifrarCon(clave, valor, campo)
      } catch (e) {
        for (const vieja of viejas) {
          try {
            return descifrarCon(vieja, valor, campo)
          } catch {
            // probar la siguiente
          }
        }
        throw e
      }
    },

    conClaveActual(valor, campo) {
      try {
        descifrarCon(clave, valor, campo)
        return true
      } catch {
        return false
      }
    },

    cifrarBytes(datos, asociado) {
      const iv = randomBytes(12)
      const c = createCipheriv('aes-256-gcm', clave, iv)
      c.setAAD(Buffer.from(asociado))
      const cuerpo = Buffer.concat([c.update(datos), c.final()])
      return Buffer.concat([CABECERA_ARCHIVO, iv, c.getAuthTag(), cuerpo])
    },

    descifrarBytes(datos, asociado) {
      for (const k of [clave, ...viejas]) {
        try {
          return descifrarBytesCon(k, datos, asociado)
        } catch {
          // probar la siguiente
        }
      }
      throw new Error('archivo cifrado inválido o alterado')
    },

    bytesConClaveActual(datos, asociado) {
      try {
        descifrarBytesCon(clave, datos, asociado)
        return true
      } catch {
        return false
      }
    },
  }
}
