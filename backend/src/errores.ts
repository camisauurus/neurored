/**
 * Errores con el mismo código estable que usa el frontend (`frontend/src/api/errors.ts`),
 * para que la interfaz los traduzca a un mensaje claro sin conocer detalles internos.
 */
export type CodigoError =
  | 'credenciales_invalidas'
  | 'cuenta_bloqueada'
  | 'codigo_invalido'
  | 'sin_permiso'
  | 'no_encontrado'
  | 'datos_invalidos'
  | 'ya_decidida'
  | 'sesion_expirada'
  | 'demasiadas_solicitudes'
  | 'correo_en_uso'
  | 'enlace_invalido'
  | 'desconocido'

const ESTADO_HTTP: Record<CodigoError, number> = {
  credenciales_invalidas: 401,
  cuenta_bloqueada: 423,
  codigo_invalido: 401,
  sin_permiso: 403,
  no_encontrado: 404,
  datos_invalidos: 400,
  ya_decidida: 409,
  sesion_expirada: 401,
  demasiadas_solicitudes: 429,
  correo_en_uso: 409,
  enlace_invalido: 410,
  desconocido: 500,
}

export class ApiError extends Error {
  readonly codigo: CodigoError
  readonly detalle?: Record<string, unknown>

  constructor(codigo: CodigoError, detalle?: Record<string, unknown>) {
    super(codigo)
    this.name = 'ApiError'
    this.codigo = codigo
    this.detalle = detalle
  }

  get estadoHttp(): number {
    return ESTADO_HTTP[this.codigo]
  }
}
