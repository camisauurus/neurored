import * as mockAdmin from './mock/admin'
import * as mockAuth from './mock/auth'
import * as mockDocente from './mock/docente'
import * as mockFamilia from './mock/familia'
import * as mockSalud from './mock/salud'
import * as mockTerapeuta from './mock/terapeuta'

/**
 * Punto único de acceso a los datos. Las pantallas importan `api` y nunca saben
 * si hablan con los datos ficticios o con la API de Node.
 *
 * Para conectar el backend: implementar los mismos módulos en `./http/` y
 * elegirlos aquí cuando `VITE_USE_MOCKS` sea "false".
 */
const usarMocks = import.meta.env.VITE_USE_MOCKS !== 'false'

if (!usarMocks) {
  console.warn('VITE_USE_MOCKS=false, pero la API HTTP aún no está implementada; se usan datos ficticios.')
}

export const api = {
  auth: mockAuth,
  familia: mockFamilia,
  terapeuta: mockTerapeuta,
  docente: mockDocente,
  salud: mockSalud,
  admin: mockAdmin,
}

export type * from './mock/familia'
export { LIMITE_TAREAS_SEMANA, MAX_DUDA, MAX_OBSERVACION } from './mock/familia'
export type {
  AccionAlerta,
  DatosSesion,
  DetalleAlerta,
  DetalleTraduccion,
  FilaAlerta,
  FilaNino,
  Ficha,
  ItemActividad,
  ItemPendiente,
  ItemRegistro,
  Notificaciones,
  Publicacion,
  ResumenPendientes,
  TipoFuente,
  TipoPendiente,
} from './mock/terapeuta'
export { MAX_PREGUNTA, MAX_RESPUESTA_SESION, MOTIVOS_RECHAZO } from './mock/terapeuta'
export type {
  DatosObservacion,
  DetalleEstudiante,
  EstudianteResumen,
  FilaEstudiante,
  ObservacionDocente,
  OrientacionDocente,
} from './mock/docente'
export { APOYOS_AULA, MAX_COMENTARIO_EQUIPO, MAX_OBSERVACION_AULA, PARTICIPACIONES } from './mock/docente'
export type {
  DatosIndicacion,
  Evolucion,
  FilaIndicacion,
  FilaPaciente,
  HitoEvolucion,
  PeriodoEvolucion,
  ResultadoIndicacion,
} from './mock/salud'
export { MAX_INDICACION, TIPOS_INDICACION } from './mock/salud'
export type { DatosTerapeuta, DetalleCuenta, FilaDisciplina, FilaEquipo, Impacto, ImpactoGrupo, Kpis, PeriodoImpacto } from './mock/admin'
export { META_TAREAS_PCT, MINIMO_GRUPO } from './mock/admin'

export { ApiError } from './errors'
