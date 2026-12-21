import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

/**
 * Dónde quedan los archivos (ya cifrados). En la base solo va la clave relativa (`aaaa/mm/<id>.nra`),
 * nunca una ruta absoluta ni un nombre que venga del usuario.
 */
export interface Almacen {
  guardar(clave: string, datos: Buffer): Promise<void>
  leer(clave: string): Promise<Buffer>
  borrar(clave: string): Promise<void>
}

const CLAVE = /^\d{4}\/\d{2}\/[0-9a-f-]{36}\.nra$/

export function claveDocumento(id: string, fecha = new Date()): string {
  const mes = String(fecha.getUTCMonth() + 1).padStart(2, '0')
  return `${fecha.getUTCFullYear()}/${mes}/${id}.nra`
}

/** Carpeta en disco (`DOCUMENTOS_DIR`). Escribe a un temporal y renombra: nunca queda un archivo a medias. */
export function almacenDisco(dir: string): Almacen {
  const raiz = path.resolve(dir)
  const ruta = (clave: string) => {
    if (!CLAVE.test(clave)) throw new Error('clave de almacenamiento inválida')
    return path.join(raiz, ...clave.split('/'))
  }
  return {
    async guardar(clave, datos) {
      const destino = ruta(clave)
      await mkdir(path.dirname(destino), { recursive: true })
      const temporal = `${destino}.${process.pid}.tmp`
      await writeFile(temporal, datos, { flag: 'wx', mode: 0o600 })
      await rename(temporal, destino)
    },
    leer: async (clave) => readFile(ruta(clave)),
    borrar: async (clave) => rm(ruta(clave), { force: true }),
  }
}

/** En memoria, para las pruebas. */
export function almacenMemoria(): Almacen & { archivos: Map<string, Buffer> } {
  const archivos = new Map<string, Buffer>()
  return {
    archivos,
    async guardar(clave, datos) {
      if (!CLAVE.test(clave)) throw new Error('clave de almacenamiento inválida')
      archivos.set(clave, Buffer.from(datos))
    },
    async leer(clave) {
      const d = archivos.get(clave)
      if (!d) throw new Error('no existe')
      return d
    },
    async borrar(clave) {
      archivos.delete(clave)
    },
  }
}
