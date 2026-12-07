import type * as M from '../mock/admin'
import { sinApi, type Servicios } from './servicios'

/** Administración (F01–F08): aún sin servicios en la API. */
export const admin: Servicios<typeof M> = sinApi<typeof M>('admin', [
  'impacto', 'impactoDisciplina', 'reporte', 'equipo', 'cuentaEquipo', 'crearTerapeuta', 'cambiarDisciplina', 'cambiarEstado', 'cuenta',
])
