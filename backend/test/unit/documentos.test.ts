import { describe, expect, it } from 'vitest'
import { CLAVE_DESARROLLO, crearCifrador } from '../../src/modulos/cifrado/cifrado.ts'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { almacenDisco, almacenMemoria, claveDocumento } from '../../src/modulos/documentos/almacen.ts'
import { disposicionDescarga, MAX_DOCUMENTO_BYTES, nombreSeguro, validarPdf } from '../../src/modulos/documentos/archivo.ts'
import { tituloValido } from '../../src/modulos/documentos/servicio.ts'

const pdf = (cuerpo = '') => Buffer.from(`%PDF-1.7\n${cuerpo}\n%%EOF\n`, 'latin1')

describe('validarPdf', () => {
  it('acepta un PDF simple', () => {
    expect(validarPdf(pdf('1 0 obj << /Type /Catalog >> endobj'))).toBeNull()
  })

  it('rechaza vacío, otro formato, PDF cortado y archivos demasiado grandes', () => {
    expect(validarPdf(Buffer.alloc(0))).toBe('vacio')
    expect(validarPdf(Buffer.from('PK\u0003\u0004 un docx %%EOF'))).toBe('no_es_pdf')
    expect(validarPdf(Buffer.from('<html>%PDF-1.4 %%EOF'))).toBe('no_es_pdf')
    expect(validarPdf(Buffer.from('%PDF-1.4 sin final'))).toBe('pdf_incompleto')
    expect(validarPdf(Buffer.concat([pdf(), Buffer.alloc(MAX_DOCUMENTO_BYTES)]))).toBe('muy_grande')
  })

  it('rechaza PDF con contenido activo, aunque el nombre venga codificado', () => {
    for (const activo of ['/JavaScript', '/JS (x)', '/Launch', '/EmbeddedFile', '/RichMedia', '/XFA', '/Java#53cript', '/#4Caunch']) {
      expect(validarPdf(pdf(`<< /S ${activo} >>`)), activo).toBe('pdf_activo')
    }
    // "/JSON" o "/Javanese" no son acciones.
    expect(validarPdf(pdf('<< /JSON 1 /Javanese 2 >>'))).toBeNull()
  })
})

describe('nombres y títulos', () => {
  it('nombreSeguro quita rutas y caracteres peligrosos y deja la extensión .pdf', () => {
    expect(nombreSeguro('C:\\Users\\x\\Informe "final".PDF')).toBe('Informe final.pdf')
    expect(nombreSeguro('../../etc/passwd')).toBe('passwd.pdf')
    expect(nombreSeguro('...')).toBe('documento.pdf')
    expect(nombreSeguro('a'.repeat(300)).length).toBeLessThanOrEqual(120)
    expect(nombreSeguro('evaluación\u0000\n.pdf')).toBe('evaluación.pdf')
  })

  it('disposicionDescarga conserva el nombre en UTF-8 y da una alternativa ASCII', () => {
    expect(disposicionDescarga('Evaluación "1".pdf')).toBe(
      `attachment; filename="Evaluaci_n _1_.pdf"; filename*=UTF-8''Evaluaci%C3%B3n%20%221%22.pdf`,
    )
  })

  it('tituloValido recorta espacios y rechaza vacío o demasiado largo', () => {
    expect(tituloValido('  Informe\n de\tevaluación ')).toBe('Informe de evaluación')
    expect(tituloValido('   ')).toBeNull()
    expect(tituloValido('x'.repeat(121))).toBeNull()
  })
})

describe('cifrado de archivos', () => {
  const cifrador = crearCifrador(CLAVE_DESARROLLO)
  const original = pdf('contenido')

  it('cifra y descifra, atado al documento', () => {
    const c = cifrador.cifrarBytes(original, 'documento:a')
    expect(c.subarray(0, 4).toString()).toBe('NRA1')
    expect(c.includes(original)).toBe(false)
    expect(cifrador.descifrarBytes(c, 'documento:a').equals(original)).toBe(true)
    // El archivo de un documento no sirve para otro.
    expect(() => cifrador.descifrarBytes(c, 'documento:b')).toThrow()
    const alterado = Buffer.from(c)
    alterado[40] = alterado[40]! ^ 1
    expect(() => cifrador.descifrarBytes(alterado, 'documento:a')).toThrow()
  })

  it('lee con una clave anterior y sabe si hay que recifrar', () => {
    const nueva = Buffer.alloc(32, 7).toString('base64')
    const viejo = cifrador.cifrarBytes(original, 'documento:a')
    const rotando = crearCifrador(nueva, [CLAVE_DESARROLLO])
    expect(rotando.descifrarBytes(viejo, 'documento:a').equals(original)).toBe(true)
    expect(rotando.bytesConClaveActual(viejo, 'documento:a')).toBe(false)
    expect(rotando.bytesConClaveActual(rotando.cifrarBytes(original, 'documento:a'), 'documento:a')).toBe(true)
    expect(() => crearCifrador(nueva).descifrarBytes(viejo, 'documento:a')).toThrow()
  })
})

describe('almacén', () => {
  it('la clave es aaaa/mm/<id>.nra y no acepta rutas arbitrarias', async () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e'
    expect(claveDocumento(id, new Date('2026-03-05T12:00:00Z'))).toBe(`2026/03/${id}.nra`)
    const a = almacenMemoria()
    await expect(a.guardar('../../x', Buffer.from('x'))).rejects.toThrow()
    await a.guardar(`2026/03/${id}.nra`, Buffer.from('x'))
    expect((await a.leer(`2026/03/${id}.nra`)).toString()).toBe('x')
  })

  it('en disco guarda, lee y borra sin dejar temporales, y rechaza claves fuera de la carpeta', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'nr-docs-'))
    try {
      const a = almacenDisco(dir)
      const clave = claveDocumento('0f8fad5b-d9cb-469f-a165-70867728950e', new Date('2026-12-21T00:00:00Z'))
      await a.guardar(clave, Buffer.from('cifrado'))
      expect((await a.leer(clave)).toString()).toBe('cifrado')
      expect(await readdir(path.join(dir, '2026', '12'))).toEqual(['0f8fad5b-d9cb-469f-a165-70867728950e.nra'])
      await expect(a.leer('../../etc/passwd')).rejects.toThrow(/inválida/)
      await a.borrar(clave)
      await expect(a.leer(clave)).rejects.toThrow()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
