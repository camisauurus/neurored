import { api } from '@/api/client'
import type { ResultadoTarea } from '@/api/types'

/**
 * "Guardar más tarde" (B09): si no hay conexión, el registro queda en este
 * dispositivo y se envía solo cuando vuelve la red. Nunca se pierde lo que la
 * familia marcó.
 */
const KEY = 'neurored:registros-pendientes'

export interface RegistroPendiente {
  tareaId: string
  resultado: ResultadoTarea
  observacion?: string
  fecha: string
}

export function leerPendientes(): RegistroPendiente[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as RegistroPendiente[]
  } catch {
    return []
  }
}

function escribirPendientes(lista: RegistroPendiente[]) {
  if (lista.length) localStorage.setItem(KEY, JSON.stringify(lista))
  else localStorage.removeItem(KEY)
}

export function guardarPendiente(r: RegistroPendiente) {
  // Un registro por tarea y día: el último reemplaza al anterior.
  escribirPendientes([...leerPendientes().filter((p) => !(p.tareaId === r.tareaId && p.fecha === r.fecha)), r])
}

/** Intenta enviar lo pendiente. Devuelve cuántos se enviaron. */
export async function enviarPendientes(): Promise<number> {
  let enviados = 0
  for (const p of leerPendientes()) {
    try {
      await api.familia.registrarTarea(p.tareaId, { resultado: p.resultado, observacion: p.observacion, fecha: p.fecha })
      escribirPendientes(leerPendientes().filter((x) => !(x.tareaId === p.tareaId && x.fecha === p.fecha)))
      enviados++
    } catch {
      break // sigue sin red: se intenta de nuevo más tarde
    }
  }
  return enviados
}
