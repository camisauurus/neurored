import type { Consentimiento, Disciplina, Nino, Usuario, Vinculo } from '../types'

/**
 * Datos ficticios para desarrollo y demo. Ningún dato es real (restricción del proyecto).
 * Personas: proto-personas del Informe 2. Casos: N1 ("T.") y N2 ("M."); B., F. y A. solo
 * aparecen en las vistas de docente y salud.
 */

export const CLAVE_DEMO = 'neurored-demo-2026'
/** Código de verificación en 2 pasos que acepta el modo de datos ficticios. */
export const CODIGO_2_PASOS_DEMO = '123456'
/** Código de respaldo (A03, "Usar un código de respaldo") que acepta el modo de datos ficticios. */
export const CODIGO_RESPALDO_DEMO = 'NR-RESPALDO-01'
/** Enlaces de demostración (con datos ficticios no se envían correos): abrir `/restablecer#<enlace>`. */
export const ENLACE_RECUPERACION_DEMO = 'demo-recuperacion-neurored-2026-enlace-de-un-uso'
export const ENLACE_INVITACION_DEMO = 'demo-invitacion-neurored-2026-enlace-de-un-uso'
export const SECRETO_2_PASOS_DEMO = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'

export const usuarios: Usuario[] = [
  {
    id: 'u-cuidadora-marcela',
    rol: 'cuidador',
    nombre: 'Marcela P.',
    nombreCorto: 'Marcela',
    iniciales: 'MP',
    email: 'marcela@neurored.test',
    telefono: '+56 9 0000 0000',
    requiere2Pasos: false,
  },
  {
    id: 'u-terapeuta-daniela',
    rol: 'terapeuta',
    nombre: 'Daniela M.',
    nombreCorto: 'Daniela M.',
    iniciales: 'DM',
    email: 'daniela@neurored.test',
    requiere2Pasos: true,
    disciplina: 'terapia_ocupacional',
    ninosACargo: 12,
  },
  {
    id: 'u-terapeuta-paula',
    rol: 'terapeuta',
    nombre: 'Paula R.',
    nombreCorto: 'Paula R.',
    iniciales: 'PR',
    email: 'paula@neurored.test',
    requiere2Pasos: true,
    disciplina: 'fonoaudiologia',
    ninosACargo: 9,
  },
  {
    id: 'u-docente-rodrigo',
    rol: 'docente',
    nombre: 'Rodrigo A.',
    nombreCorto: 'Prof. Rodrigo A.',
    iniciales: 'RA',
    email: 'rodrigo@neurored.test',
    requiere2Pasos: false,
    cargo: 'Profesor PIE',
    institucion: 'Colegio Los Aromos',
  },
  {
    id: 'u-salud-soto',
    rol: 'salud',
    nombre: 'Dra. Soto',
    nombreCorto: 'Dra. Soto',
    iniciales: 'DS',
    email: 'soto@neurored.test',
    requiere2Pasos: true,
    cargo: 'Neuróloga',
    institucion: 'Centro de Salud Las Acacias',
  },
  {
    id: 'u-admin-fundacion',
    rol: 'admin',
    nombre: 'Andrea R.',
    nombreCorto: 'Andrea',
    iniciales: 'AR',
    email: 'admin@neurored.test',
    requiere2Pasos: true,
    cargo: 'Administración de la fundación',
  },
  // Resto del equipo de la fundación (F04). Solo aparecen en la vista de administración.
  terapeutaEquipo('javier', 'Javier L.', 'JL', 'psicologia', 10),
  terapeutaEquipo('valentina', 'Valentina C.', 'VC', 'terapia_ocupacional', 7),
  terapeutaEquipo('tomas', 'Tomás H.', 'TH', 'fonoaudiologia', 6),
  terapeutaEquipo('sofia', 'Sofía T.', 'ST', 'psicopedagogia', 5),
  terapeutaEquipo('ignacio', 'Ignacio P.', 'IP', 'neurociencias', 3),
  { ...terapeutaEquipo('carla', 'Carla V.', 'CV', 'equinoterapia', 4), activo: false, dosPasosActiva: false },
]

function terapeutaEquipo(id: string, nombre: string, iniciales: string, disciplina: Disciplina, ninosACargo: number): Usuario {
  return {
    id: `u-terapeuta-${id}`,
    rol: 'terapeuta',
    nombre,
    nombreCorto: nombre,
    iniciales,
    email: `${id}@neurored.test`,
    requiere2Pasos: true,
    disciplina,
    ninosACargo,
  }
}

export const ninos: Nino[] = [
  { id: 'n1', codigo: 'NR-0142', inicial: 'T.', edad: 8, equipo: ['terapia_ocupacional', 'fonoaudiologia', 'psicologia'], curso: '3° básico' },
  { id: 'n2', codigo: 'NR-0158', inicial: 'M.', edad: 6, equipo: ['terapia_ocupacional', 'equinoterapia'] },
  { id: 'n3', codigo: 'NR-0103', inicial: 'J.', edad: 10, equipo: ['terapia_ocupacional', 'psicopedagogia'] },
  { id: 'n4', codigo: 'NR-0119', inicial: 'B.', edad: 9, equipo: ['psicologia'], curso: '3° básico' },
  { id: 'n5', codigo: 'NR-0131', inicial: 'F.', edad: 10, equipo: ['psicopedagogia'], curso: '4° básico' },
  { id: 'n6', codigo: 'NR-0127', inicial: 'A.', edad: 9, equipo: ['neurociencias', 'psicologia'] },
]

export const vinculos: Vinculo[] = [
  { usuarioId: 'u-cuidadora-marcela', ninoId: 'n1', vigente: true, parentesco: 'Madre y representante legal' },
  { usuarioId: 'u-terapeuta-daniela', ninoId: 'n1', vigente: true },
  { usuarioId: 'u-terapeuta-daniela', ninoId: 'n2', vigente: true },
  { usuarioId: 'u-terapeuta-daniela', ninoId: 'n3', vigente: true },
  { usuarioId: 'u-terapeuta-paula', ninoId: 'n1', vigente: true },
  { usuarioId: 'u-docente-rodrigo', ninoId: 'n1', vigente: true },
  { usuarioId: 'u-salud-soto', ninoId: 'n1', vigente: true },
  { usuarioId: 'u-docente-rodrigo', ninoId: 'n4', vigente: true },
  { usuarioId: 'u-docente-rodrigo', ninoId: 'n5', vigente: true },
  { usuarioId: 'u-salud-soto', ninoId: 'n6', vigente: true },
]

export const consentimientos: Consentimiento[] = [
  {
    id: 'c1',
    ninoId: 'n1',
    actor: 'terapeuta',
    usuarioId: 'u-terapeuta-daniela',
    alcance: 'Ve el plan completo, los registros de la casa y los informes del equipo.',
    otorgadoEn: '2026-10-29',
    revocadoEn: null,
  },
  {
    id: 'c2',
    ninoId: 'n1',
    actor: 'escuela',
    usuarioId: 'u-docente-rodrigo',
    alcance: 'Ve solo las estrategias para el aula. Nunca ve diagnósticos ni medicación.',
    vigenteHasta: '2027-06-30',
    otorgadoEn: '2026-11-05',
    revocadoEn: null,
  },
  {
    id: 'c3',
    ninoId: 'n1',
    actor: 'salud',
    usuarioId: 'u-salud-soto',
    alcance: 'Ve la evolución integral y registra indicaciones.',
    vigenteHasta: '2027-06-30',
    otorgadoEn: '2026-11-05',
    revocadoEn: null,
  },
  {
    id: 'c5',
    ninoId: 'n1',
    actor: 'salud',
    especialidad: 'Psiquiatra',
    alcance: 'Nadie de este tipo puede ver la información de T.',
    otorgadoEn: null,
    revocadoEn: null,
  },
  {
    id: 'c4',
    ninoId: 'n2',
    actor: 'terapeuta',
    usuarioId: 'u-terapeuta-daniela',
    alcance: 'Ve el plan completo, los registros de la casa y los informes del equipo.',
    otorgadoEn: '2026-10-29',
    revocadoEn: null,
  },
  {
    id: 'c6',
    ninoId: 'n3',
    actor: 'terapeuta',
    usuarioId: 'u-terapeuta-daniela',
    alcance: 'Ve el plan completo, los registros de la casa y los informes del equipo.',
    otorgadoEn: '2026-09-14',
    revocadoEn: null,
  },
  {
    id: 'c7',
    ninoId: 'n4',
    actor: 'escuela',
    usuarioId: 'u-docente-rodrigo',
    alcance: 'Ve solo las estrategias para el aula. Nunca ve diagnósticos ni medicación.',
    vigenteHasta: '2027-06-30',
    otorgadoEn: '2026-08-12',
    revocadoEn: null,
  },
  {
    // Autorización vencida: el docente ve el nombre en su lista, pero no la información (D06).
    id: 'c8',
    ninoId: 'n5',
    actor: 'escuela',
    usuarioId: 'u-docente-rodrigo',
    alcance: 'Ve solo las estrategias para el aula. Nunca ve diagnósticos ni medicación.',
    vigenteHasta: '2026-11-20',
    otorgadoEn: '2026-03-20',
    revocadoEn: null,
  },
  {
    id: 'c9',
    ninoId: 'n6',
    actor: 'salud',
    usuarioId: 'u-salud-soto',
    alcance: 'Ve la evolución integral y registra indicaciones.',
    vigenteHasta: '2027-06-30',
    otorgadoEn: '2026-09-02',
    revocadoEn: null,
  },
]
