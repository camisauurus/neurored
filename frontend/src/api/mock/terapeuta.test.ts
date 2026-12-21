import { hoyISO } from '@/lib/fechas'
import * as familia from './familia'
import { leer, reiniciarDatos } from './store'
import * as terapeuta from './terapeuta'

function entrarComo(usuarioId: string) {
  sessionStorage.setItem('neurored:sesion', JSON.stringify({ usuarioId, verificado: true }))
}

describe('servicios de la terapeuta (datos ficticios)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    reiniciarDatos()
    entrarComo('u-terapeuta-daniela')
  })
  afterEach(() => vi.useRealTimers())

  async function esperar<T>(p: Promise<T>): Promise<T> {
    p.catch(() => {})
    await vi.runAllTimersAsync()
    return p
  }

  it('Pendientes reúne alertas, propuestas, traducciones y lo nuevo del hogar', async () => {
    const r = await esperar(terapeuta.pendientes())
    expect(r.terapeuta).toBe('T.O. Daniela M.')
    expect(r.porRevisar[0]).toMatchObject({ tipo: 'alerta', urgente: true })
    expect(r.contadores).toMatchObject({ propuestas: 1, traducciones: 2, alertas: 1 })
    expect(r.contadores.registros).toBeGreaterThan(0)
  })

  it('lo que registra la familia aparece en Pendientes y deja de contar al abrir los registros', async () => {
    const antes = (await esperar(terapeuta.pendientes())).contadores.registros
    entrarComo('u-cuidadora-marcela')
    await esperar(familia.registrarTarea('t-pausa', { resultado: 'funciono', observacion: 'Saltó como canguro' }))
    entrarComo('u-terapeuta-daniela')
    const despues = await esperar(terapeuta.pendientes())
    expect(despues.contadores.registros).toBe(antes + 1)
    expect(despues.desdeHogarYEscuela[0].titulo).toBe('Marcela registró: Funcionó')

    const items = JSON.stringify(await esperar(terapeuta.registros('n1')))
    expect(items).toContain('Prof. Rodrigo A.')
    expect(items).not.toContain('..')
    const vistos = await esperar(terapeuta.pendientes())
    expect(vistos.desdeHogarYEscuela.some((i) => i.ninoId === 'n1')).toBe(false)
  })

  it('ciclo completo: aprobar la propuesta y luego la traducción la publica a la familia con su tarea', async () => {
    const { traduccionId } = await esperar(terapeuta.aprobarPropuesta('p1'))
    // Antes de aprobar la traducción, la familia no ve nada nuevo (PF-02).
    expect(leer().informes.find((i) => i.id === traduccionId)?.estado).toBe('pendiente')

    const pub = await esperar(terapeuta.aprobarTraduccion(traduccionId))
    expect(pub.familia).toBe('Marcela')
    expect(pub.orientacionId).toBe('oa-1')

    entrarComo('u-cuidadora-marcela')
    const inicio = await esperar(familia.inicio())
    expect(inicio.informe?.id).toBe(traduccionId)
    const t = await esperar(familia.tareas())
    const nueva = leer().informes.find((i) => i.id === traduccionId)!.tareaId!
    expect(leer().tareas.find((x) => x.id === nueva)).toMatchObject({ titulo: 'Pausa de movimiento en la mañana', activa: true })
    expect(t.hoy.length + t.estaSemana.length).toBeGreaterThan(0)
  })

  it('rechazar una propuesta guarda el motivo y no cambia el plan', async () => {
    const tareasAntes = leer().tareas.length
    await esperar(terapeuta.rechazarPropuesta('p1', { motivo: 'contradice', comentario: ' La psicóloga trabaja calma antes del colegio ' }))
    const p = leer().propuestas.find((x) => x.id === 'p1')!
    expect(p).toMatchObject({ estado: 'rechazada', motivoRechazo: 'contradice', comentarioRechazo: 'La psicóloga trabaja calma antes del colegio' })
    expect(leer().tareas.length).toBe(tareasAntes)
    await expect(esperar(terapeuta.aprobarPropuesta('p1'))).rejects.toBeTruthy()
  })

  it('el Analista solo cita registros de las fuentes elegidas', async () => {
    const p = await esperar(terapeuta.pedirPropuesta('n1', { pregunta: '¿Cómo seguir con la pausa de movimiento?', fuentes: ['hogar'] }))
    expect(p.estado).toBe('pendiente')
    expect(p.fuentes.every((f) => f.tipo === 'hogar')).toBe(true)
    expect(p.estrategiaId).toBe('e-pausas')
  })

  it('sin conexión el Analista no responde y no se crea ninguna propuesta (C19)', async () => {
    const antes = leer().propuestas.length
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await expect(esperar(terapeuta.pedirPropuesta('n1', { pregunta: 'Algo', fuentes: ['sesion'] }))).rejects.toMatchObject({
      codigo: 'sin_conexion',
    })
    online.mockRestore()
    expect(leer().propuestas.length).toBe(antes)
  })

  it('registrar una sesión la suma a los registros y al historial', async () => {
    await esperar(
      terapeuta.registrarSesion('n1', {
        fecha: hoyISO(),
        disciplina: 'terapia_ocupacional',
        objetivoId: 'o1',
        estrategiaId: 'e-pausas',
        respuesta: 'Se mantuvo sentado 9 minutos tras pausa de saltos.',
      }),
    )
    // Se busca por su texto: antes de las 08:30 la indicación de salud de hoy queda más arriba.
    const r = await esperar(terapeuta.registros('n1'))
    expect(r.items.find((i) => i.tipo === 'sesion' && JSON.stringify(i).includes('9 minutos'))).toMatchObject({ etiqueta: 'Sesión TO' })
    const h = await esperar(terapeuta.historial('n1'))
    expect(h.eventos[0].accion).toBe('Registró sesión de TO')
  })

  it('"No hay conflicto" cierra la alerta y publica la indicación de salud', async () => {
    await esperar(terapeuta.resolverAlerta('a-conflicto', 'publicar'))
    expect(leer().alertas.find((a) => a.id === 'a-conflicto')?.revisada).toBe(true)
    expect(leer().registrosEquipo.find((r) => r.id === 'sal-1')?.visibleFamilia).toBe(true)
    const { abiertas } = await esperar(terapeuta.alertas())
    expect(abiertas).toHaveLength(0)
  })

  it('la ayuda urgente y las dudas de la familia llegan como alertas', async () => {
    entrarComo('u-cuidadora-marcela')
    await esperar(familia.pedirAyudaUrgente())
    await esperar(familia.enviarDuda({ tema: 'tarea', texto: '¿Puedo hacer la pausa en la tarde?' }))
    entrarComo('u-terapeuta-daniela')
    const { abiertas } = await esperar(terapeuta.alertas())
    expect(abiertas.map((a) => a.origen)).toEqual(expect.arrayContaining(['familia_urgencia', 'familia_duda']))
  })

  it('sin consentimiento vigente, la ficha responde sin permiso (deny by default)', async () => {
    await expect(esperar(terapeuta.ficha('n-inexistente'))).rejects.toMatchObject({ codigo: 'sin_permiso' })
    entrarComo('u-cuidadora-marcela')
    await expect(esperar(terapeuta.pendientes())).rejects.toMatchObject({ codigo: 'sin_permiso' })
  })

  it('el máximo semanal va de 1 a 3 y la familia lo ve', async () => {
    await expect(esperar(terapeuta.cambiarLimite('n1', 5))).rejects.toBeTruthy()
    await esperar(terapeuta.cambiarLimite('n1', 2))
    entrarComo('u-cuidadora-marcela')
    expect((await esperar(familia.tareas())).limiteSemana).toBe(2)
  })

  it('documentos del caso: sube un PDF, lo lista, lo descarga y lo anota en el historial', async () => {
    const pdf = new Blob(['%PDF-1.4\n1 0 obj << >> endobj\n%%EOF\n'], { type: 'application/pdf' })
    const doc = await esperar(terapeuta.subirDocumento('n1', { titulo: '  Informe   escolar ', nombre: 'C:\\docs\\escolar.PDF', archivo: pdf }))
    expect(doc).toMatchObject({ titulo: 'Informe escolar', nombre: 'escolar.pdf', tamano: pdf.size })
    const { documentos } = await esperar(terapeuta.documentos('n1'))
    expect(documentos.map((d) => d.id)).toEqual([doc.id])
    expect(documentos[0]).not.toHaveProperty('ninoId')
    expect((await esperar(terapeuta.descargarDocumento(doc.id))).nombre).toBe('escolar.pdf')
    expect((await esperar(terapeuta.historial('n1'))).eventos[0]?.accion).toBe('Subió un documento')
  })

  it('documentos del caso: rechaza lo que no es PDF y a quien no tiene acceso', async () => {
    const motivo = (p: Promise<unknown>) => esperar(p).then(() => null, (e: { detalle?: { motivo?: string } }) => e.detalle?.motivo)
    const pdf = new Blob(['%PDF-1.4 %%EOF'])
    expect(await motivo(terapeuta.subirDocumento('n1', { titulo: 'x', nombre: 'x.pdf', archivo: new Blob(['MZ ejecutable']) }))).toBe('no_es_pdf')
    expect(await motivo(terapeuta.subirDocumento('n1', { titulo: 'x', nombre: 'x.pdf', archivo: new Blob([]) }))).toBe('vacio')
    expect(await motivo(terapeuta.subirDocumento('n1', { titulo: '  ', nombre: 'x.pdf', archivo: pdf }))).toBe('titulo')
    const doc = await esperar(terapeuta.subirDocumento('n1', { titulo: 'Informe', nombre: 'x.pdf', archivo: pdf }))
    entrarComo('u-cuidadora-marcela')
    await expect(esperar(terapeuta.documentos('n1'))).rejects.toMatchObject({ codigo: 'sin_permiso' })
    await expect(esperar(terapeuta.descargarDocumento(doc.id))).rejects.toMatchObject({ codigo: 'sin_permiso' })
    entrarComo('u-terapeuta-daniela')
    await expect(esperar(terapeuta.descargarDocumento('doc-inexistente'))).rejects.toMatchObject({ codigo: 'sin_permiso' })
  })
})
