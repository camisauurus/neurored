import { hoyISO, sumarDias } from '@/lib/fechas'
import * as admin from './admin'
import * as auth from './auth'
import * as docente from './docente'
import { CLAVE_DEMO } from './fixtures'
import * as salud from './salud'
import { leer, reiniciarDatos } from './store'
import * as terapeuta from './terapeuta'

function entrarComo(usuarioId: string) {
  sessionStorage.setItem('neurored:sesion', JSON.stringify({ usuarioId, verificado: true }))
}

describe('servicios de docente, salud y administración (datos ficticios)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    reiniciarDatos()
  })
  afterEach(() => vi.useRealTimers())

  async function esperar<T>(p: Promise<T>): Promise<T> {
    p.catch(() => {})
    await vi.runAllTimersAsync()
    return p
  }

  describe('docente', () => {
    beforeEach(() => entrarComo('u-docente-rodrigo'))

    it('ve sus estudiantes; con la autorización vencida, sin la orientación', async () => {
      const { filas } = await esperar(docente.estudiantes())
      expect(filas.map((f) => f.nino.inicial)).toEqual(['T.', 'B.', 'F.'])
      expect(filas.find((f) => f.nino.inicial === 'T.')).toMatchObject({ acceso: true, nueva: true, orientacion: { titulo: 'Pausa breve de movimiento' } })
      const f = filas.find((x) => x.nino.inicial === 'F.')!
      expect(f).toMatchObject({ acceso: false, motivo: 'vencido' })
      expect(f.orientacion).toBeUndefined()
      await expect(esperar(docente.estudiante('n5'))).resolves.toMatchObject({ acceso: false, desde: '2026-11-20' })
      await expect(esperar(docente.registrarObservacion('n5', { participacion: 'alta', apoyos: [], comoSeRegulo: 'Bien' }))).rejects.toMatchObject({
        codigo: 'sin_permiso',
      })
    })

    it('no ve a niños sin vínculo ni el detalle clínico, y abrir la orientación la marca como vista', async () => {
      await expect(esperar(docente.estudiante('n2'))).rejects.toMatchObject({ codigo: 'sin_permiso' })
      const d = await esperar(docente.estudiante('n1'))
      expect(d).toMatchObject({ acceso: true, orientacion: { aprobadaPor: 'Daniela M.', duracionMin: 1 } })
      expect(JSON.stringify(d)).not.toMatch(/somnolencia|tratamiento/i)
      const { filas } = await esperar(docente.estudiantes())
      expect(filas.find((f) => f.nino.id === 'n1')?.nueva).toBe(false)
    })

    it('la observación llega a la terapeuta responsable (D03 → C01)', async () => {
      const r = await esperar(
        docente.registrarObservacion('n1', { participacion: 'media', apoyos: ['Pausa activa', 'otra cosa'], comoSeRegulo: 'Participó en lenguaje' }),
      )
      expect(r.terapeuta).toBe('Daniela M.')
      const reg = leer().registrosEquipo.find((x) => x.id === r.id)!
      expect(reg).toMatchObject({ tipo: 'observacion_escolar', titulo: 'Participación media', apoyos: ['Pausa activa'], vistoPorTerapeuta: false })
      expect((await esperar(docente.observaciones()))[0].id).toBe(r.id)
      entrarComo('u-terapeuta-daniela')
      const p = await esperar(terapeuta.pendientes())
      expect(p.desdeHogarYEscuela.some((x) => x.id === r.id)).toBe(true)
    })

    it('cuando la terapeuta aprueba una orientación nueva, el docente la ve como "Nueva"', async () => {
      await esperar(docente.estudiante('n1'))
      entrarComo('u-terapeuta-daniela')
      await esperar(terapeuta.aprobarOrientacion('oa-1'))
      entrarComo('u-docente-rodrigo')
      const { filas } = await esperar(docente.estudiantes())
      expect(filas.find((f) => f.nino.id === 'n1')).toMatchObject({ nueva: true, orientacion: { id: 'oa-1' } })
    })
  })

  describe('salud', () => {
    beforeEach(() => entrarComo('u-salud-soto'))

    it('ve solo pacientes autorizados, con su próximo control', async () => {
      const { filas } = await esperar(salud.pacientes())
      expect(filas.map((f) => f.nino.inicial)).toEqual(['T.', 'A.'])
      expect(filas[0]).toMatchObject({ disciplinas: 3, proximoControl: sumarDias(hoyISO(), 43) })
      await expect(esperar(salud.evolucion('n2'))).rejects.toMatchObject({ codigo: 'sin_permiso' })
    })

    it('la evolución resume terapia, hogar y escuela sin los textos de la familia', async () => {
      const e = await esperar(salud.evolucion('n1'))
      expect(e.objetivo?.titulo).toBe('Sentarse a hacer tareas 10 minutos')
      expect(e.stats.observaciones).toBe(2)
      expect(e.escuela[0].titulo).toBe('Participación media')
      const familia = leer().registros.filter((r) => r.ninoId === 'n1' && r.observacion)
      for (const r of familia) expect(JSON.stringify(e)).not.toContain(r.observacion!)
    })

    it('una medicación que choca con una estrategia avisa a la terapeuta y queda en revisión (E03 → C17)', async () => {
      const r = await esperar(
        salud.registrarIndicacion('n1', { tipo: 'medicacion', detalle: 'Nuevo horario de la dosis en la mañana.', vigenteDesde: hoyISO() }),
      )
      expect(r.conflicto).toEqual({ estrategia: 'Pausa de movimiento antes de tareas de mesa', terapeuta: 'Daniela M.' })
      expect((await esperar(salud.indicaciones())).find((i) => i.id === r.id)).toMatchObject({ estado: 'en_revision', titulo: 'Nuevo horario de la dosis en la mañana' })
      entrarComo('u-terapeuta-daniela')
      const { abiertas } = await esperar(terapeuta.alertas())
      const alerta = abiertas.find((a) => a.conflicto?.registroId === r.id)!
      expect(alerta.urgente).toBe(true)
      await esperar(terapeuta.resolverAlerta(alerta.id, 'publicar'))
      entrarComo('u-salud-soto')
      expect((await esperar(salud.indicaciones())).find((i) => i.id === r.id)?.estado).toBe('vigente')
    })

    it('un control no genera conflicto y exige la fecha', async () => {
      await expect(esperar(salud.registrarIndicacion('n6', { tipo: 'control', detalle: 'Control anual', vigenteDesde: hoyISO() }))).rejects.toThrow()
      const r = await esperar(
        salud.registrarIndicacion('n6', { tipo: 'control', detalle: 'Control anual', vigenteDesde: hoyISO(), proximoControl: sumarDias(hoyISO(), 30) }),
      )
      expect(r.conflicto).toBeNull()
    })
  })

  describe('administración', () => {
    beforeEach(() => entrarComo('u-admin-fundacion'))

    it('solo ve datos agregados y suma los grupos de menos de 5 casos', async () => {
      const i = await esperar(admin.impacto('mes'))
      expect(i.kpis.familias).toBe(42)
      expect(i.serie).toHaveLength(5)
      expect(i.disciplinas.at(-1)).toEqual({ id: 'otras', nombre: 'Otras (grupos < 5)', familias: 5, avancePct: null })
      expect(i.disciplinas.every((d) => d.id === 'otras' || d.familias >= 5)).toBe(true)
      await expect(esperar(admin.impactoDisciplina('equinoterapia'))).resolves.toEqual({ tipo: 'agrupada', nombre: 'Equinoterapia', mes: i.mes })
      const otras = await esperar(admin.impactoDisciplina('otras'))
      expect(otras).toMatchObject({ tipo: 'otras', kpis: { familias: 5 } })
    })

    it('crea cuentas sin repetir correos y desactivar impide ingresar', async () => {
      await expect(esperar(admin.crearTerapeuta({ nombre: 'Otra', email: 'DANIELA@neurored.test', disciplina: 'psicologia' }))).rejects.toThrow(
        'correo_en_uso',
      )
      const { id } = await esperar(admin.crearTerapeuta({ nombre: 'Rosa  Díaz', email: 'rosa@neurored.test', disciplina: 'psicologia' }))
      expect(await esperar(admin.cuentaEquipo(id))).toMatchObject({ iniciales: 'RD', dosPasos: 'pendiente', activo: true, ninos: 0 })

      await esperar(admin.cambiarEstado('u-terapeuta-daniela', false))
      await expect(esperar(auth.iniciarSesion('daniela@neurored.test', CLAVE_DEMO))).rejects.toMatchObject({ codigo: 'credenciales_invalidas' })
      entrarComo('u-terapeuta-daniela')
      await expect(esperar(terapeuta.pendientes())).rejects.toMatchObject({ codigo: 'sin_permiso' })
    })

    it('cada perfil solo usa sus propios servicios', async () => {
      entrarComo('u-docente-rodrigo')
      await expect(esperar(admin.impacto())).rejects.toMatchObject({ codigo: 'sin_permiso' })
      await expect(esperar(salud.pacientes())).rejects.toMatchObject({ codigo: 'sin_permiso' })
      entrarComo('u-salud-soto')
      await expect(esperar(docente.estudiantes())).rejects.toMatchObject({ codigo: 'sin_permiso' })
      await expect(esperar(admin.equipo())).rejects.toMatchObject({ codigo: 'sin_permiso' })
    })
  })
})
