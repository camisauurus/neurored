export type CodigoError =
  | 'credenciales_invalidas'
  | 'cuenta_bloqueada'
  | 'codigo_invalido'
  | 'sin_permiso'
  | 'no_encontrado'
  | 'sin_conexion'
  | 'cancelado'
  | 'desconocido'

/** Error de la API con un código estable que la interfaz traduce a un mensaje claro. */
export class ApiError extends Error {
  readonly codigo: CodigoError
  readonly detalle?: Record<string, unknown>

  constructor(codigo: CodigoError, message?: string, detalle?: Record<string, unknown>) {
    super(message ?? codigo)
    this.name = 'ApiError'
    this.codigo = codigo
    this.detalle = detalle
  }
}
