/**
 * Reglas del archivo que sube la terapeuta (sin base de datos ni disco: se prueban solas).
 *
 * Solo PDF, porque es el formato de los informes de las disciplinas (Informe 2, «Archivos
 * originales»). Se valida el contenido, no solo la extensión: la firma `%PDF-` al inicio y el fin de
 * archivo `%%EOF`. Además se rechazan los PDF «activos» (JavaScript, acciones de lanzamiento o archivos
 * incrustados), que son la forma habitual de usar un PDF para atacar a quien lo abre.
 */

export const MAX_DOCUMENTO_BYTES = 10 * 1024 * 1024
export const MAX_TITULO_DOCUMENTO = 120
export const MAX_NOMBRE_ARCHIVO = 120

export type MotivoArchivo = 'vacio' | 'muy_grande' | 'no_es_pdf' | 'pdf_incompleto' | 'pdf_activo'

/** Marcas de contenido activo en un PDF. Se buscan en el texto crudo, también con nombres codificados (`#4A`). */
const ACTIVO = [/\/JavaScript\b/, /\/JS\b/, /\/Launch\b/, /\/EmbeddedFile\b/, /\/RichMedia\b/, /\/XFA\b/]

/** Revierte los nombres codificados de PDF (`/Java#53cript` → `/JavaScript`) para que no esquiven la búsqueda. */
function nombresPlanos(texto: string): string {
  return texto.replace(/#([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
}

export function validarPdf(datos: Buffer): MotivoArchivo | null {
  if (datos.length === 0) return 'vacio'
  if (datos.length > MAX_DOCUMENTO_BYTES) return 'muy_grande'
  if (!datos.subarray(0, 5).equals(Buffer.from('%PDF-'))) return 'no_es_pdf'
  // `%%EOF` debe aparecer cerca del final (se admiten saltos de línea o basura breve después).
  if (!datos.subarray(Math.max(0, datos.length - 1024)).includes('%%EOF')) return 'pdf_incompleto'
  const texto = nombresPlanos(datos.toString('latin1'))
  if (ACTIVO.some((r) => r.test(texto))) return 'pdf_activo'
  return null
}

/**
 * Nombre de archivo que se muestra y se ofrece al descargar: sin rutas, sin caracteres de control ni
 * los que Windows prohíbe, recortado y siempre con extensión `.pdf`.
 */
export function nombreSeguro(nombre: string): string {
  const base = (nombre.split(/[\\/]/).pop() ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
  const sinExt = base.replace(/\.pdf$/i, '').slice(0, MAX_NOMBRE_ARCHIVO - 4).trim()
  return `${sinExt || 'documento'}.pdf`
}

/** Cabecera Content-Disposition para descargar con el nombre original (RFC 6266 / 5987). */
export function disposicionDescarga(nombre: string): string {
  const ascii = nombre.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`
}
