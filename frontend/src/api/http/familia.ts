import type * as M from '../mock/familia'
import { get, post, seg } from './cliente'
import { sinApi, type Servicios } from './servicios'

/**
 * Familia: hoy la API ofrece los permisos de escuela y salud (HU09). El resto (inicio, tareas,
 * informes, glosario, cápsulas, ayuda y cuenta) llega en el siguiente sprint del backend.
 */

const F = '/api/familia'

const disponibles = {
  permisos: () => get<Awaited<ReturnType<typeof M.permisos>>>(`${F}/permisos`),
  revocarPermiso: (id: string) => post<M.Permiso>(`${F}/permisos/${seg(id)}/revocar`),
  autorizarPermiso: (id: string) => post<M.Permiso>(`${F}/permisos/${seg(id)}/autorizar`),
}

export const familia: Servicios<typeof M> = {
  ...sinApi<typeof M>('familia', [
    'inicio', 'tareas', 'tarea', 'registrarTarea', 'informe', 'glosario', 'termino', 'guardarTermino',
    'capsulas', 'capsula', 'opinarCapsula', 'pedirAyudaUrgente', 'enviarDuda', 'cuenta', 'guardarPerfilLectura',
  ]),
  ...disponibles,
}
