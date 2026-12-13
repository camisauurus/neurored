import type { Cliente } from '../../db.ts'
import type { Rol } from '../acceso/politica.ts'

/** Usuario tal como lo espera el frontend (`frontend/src/api/types.ts`, interfaz Usuario). */
export interface UsuarioDto {
  id: string
  rol: Rol
  nombre: string
  nombreCorto: string
  iniciales: string
  email: string
  telefono?: string
  requiere2Pasos: boolean
  disciplina?: string
  cargo?: string
  institucion?: string
  activo: boolean
  dosPasosActiva: boolean
  ultimoIngreso?: string
}

export interface FilaUsuario {
  id: string
  rol: Rol
  email: string
  clave_hash: string
  nombre: string
  nombre_corto: string
  iniciales: string
  telefono: string | null
  disciplina: string | null
  cargo: string | null
  institucion: string | null
  requiere_2_pasos: boolean
  totp_secreto: string | null
  activo: boolean
  ultimo_ingreso: Date | null
}

const COLUMNAS = `id, rol, email, clave_hash, nombre, nombre_corto, iniciales, telefono, disciplina, cargo,
  institucion, requiere_2_pasos, totp_secreto, activo, ultimo_ingreso`

export async function usuarioPorEmail(c: Cliente, email: string): Promise<FilaUsuario | null> {
  const r = await c.query<FilaUsuario>(`SELECT ${COLUMNAS} FROM usuario WHERE email = $1`, [email])
  return r.rows[0] ?? null
}

export async function usuarioPorId(c: Cliente, id: string): Promise<FilaUsuario | null> {
  const r = await c.query<FilaUsuario>(`SELECT ${COLUMNAS} FROM usuario WHERE id = $1`, [id])
  return r.rows[0] ?? null
}

// Se crea una sola vez: construir un Intl.DateTimeFormat por llamada costaba ~0,2 ms de CPU y,
// en listas largas (bandeja de pendientes), bloqueaba el hilo de Node (prueba de carga, 13-12-2026).
const FORMATO_CHILE = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Santiago',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** "AAAA-MM-DDTHH:mm" en hora de Chile, como las fechas del frontend. */
export function fechaHoraLocal(d: Date): string {
  return FORMATO_CHILE.format(d).replace(' ', 'T')
}

/** "AAAA-MM-DD" de hoy en Chile. */
export function hoyLocal(d = new Date()): string {
  return fechaHoraLocal(d).slice(0, 10)
}

export function aDto(u: FilaUsuario): UsuarioDto {
  const dto: UsuarioDto = {
    id: u.id,
    rol: u.rol,
    nombre: u.nombre,
    nombreCorto: u.nombre_corto,
    iniciales: u.iniciales,
    email: u.email,
    requiere2Pasos: u.requiere_2_pasos,
    activo: u.activo,
    dosPasosActiva: !!u.totp_secreto,
  }
  if (u.telefono) dto.telefono = u.telefono
  if (u.disciplina) dto.disciplina = u.disciplina
  if (u.cargo) dto.cargo = u.cargo
  if (u.institucion) dto.institucion = u.institucion
  if (u.ultimo_ingreso) dto.ultimoIngreso = fechaHoraLocal(u.ultimo_ingreso)
  return dto
}
