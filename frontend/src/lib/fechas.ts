/**
 * Fechas en hora local de Chile, sin librerías. Las fechas de día van como
 * "AAAA-MM-DD" y las de día con hora como "AAAA-MM-DDTHH:mm".
 */

const pad = (n: number) => String(n).padStart(2, '0')

export function aISO(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function hoyISO(): string {
  return aISO(new Date())
}

/** Convierte "AAAA-MM-DD" (o con hora) a Date local, sin el corrimiento de UTC. */
export function aFecha(iso: string): Date {
  const [dia, hora = '00:00'] = iso.split('T')
  const [a, m, d] = dia.split('-').map(Number)
  const [h, min] = hora.split(':').map(Number)
  return new Date(a, m - 1, d, h, min)
}

export function sumarDias(iso: string, n: number): string {
  const d = aFecha(iso)
  d.setDate(d.getDate() + n)
  return aISO(d)
}

export function diaSemana(iso: string): number {
  return aFecha(iso).getDay()
}

/** Días entre dos fechas (b - a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((aFecha(b.slice(0, 10)).getTime() - aFecha(a.slice(0, 10)).getTime()) / 86_400_000)
}

const sinPunto = (s: string) => s.replace('.', '')

/** "24/11" */
export function fmtCorto(iso: string): string {
  const d = aFecha(iso)
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`
}

/** "lun 23" */
export function fmtDiaCorto(iso: string): string {
  const d = aFecha(iso)
  return `${sinPunto(d.toLocaleDateString('es-CL', { weekday: 'short' }))} ${d.getDate()}`
}

/** "jueves 26" */
export function fmtDiaLargo(iso: string): string {
  const d = aFecha(iso)
  return `${d.toLocaleDateString('es-CL', { weekday: 'long' })} ${d.getDate()}`
}

/** "Jueves 26/11 · 10:00" */
export function fmtSesion(iso: string): string {
  const d = aFecha(iso)
  const dia = d.toLocaleDateString('es-CL', { weekday: 'long' })
  return `${dia[0].toUpperCase()}${dia.slice(1)} ${fmtCorto(iso)} · ${fmtHora(iso)}`
}

/** "15:42" */
export function fmtHora(iso: string): string {
  const d = aFecha(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "30/06/2027" */
export function fmtLargo(iso: string): string {
  const d = aFecha(iso)
  return `${fmtCorto(iso)}/${d.getFullYear()}`
}

/** "17 al 21/11" */
export function fmtPeriodo(desde: string, hasta: string): string {
  const a = aFecha(desde)
  const b = aFecha(hasta)
  return a.getMonth() === b.getMonth() ? `${a.getDate()} al ${fmtCorto(hasta)}` : `${fmtCorto(desde)} al ${fmtCorto(hasta)}`
}

/** Fecha y hora actual en formato local "AAAA-MM-DDTHH:mm". */
export function ahoraISO(): string {
  const d = new Date()
  return `${aISO(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** "Miércoles 25/11" */
export function fmtDiaFecha(iso: string): string {
  const dia = aFecha(iso).toLocaleDateString('es-CL', { weekday: 'long' })
  return `${dia[0].toUpperCase()}${dia.slice(1)} ${fmtCorto(iso)}`
}

/** Para listas y líneas de tiempo: "hoy 08:10", "ayer", "24/11". */
export function fmtCuando(iso: string, conHora = true): string {
  const d = diasEntre(iso, hoyISO())
  if (d === 0) return conHora && iso.includes('T') ? `hoy ${fmtHora(iso)}` : 'hoy'
  if (d === 1) return 'ayer'
  return fmtCorto(iso)
}
