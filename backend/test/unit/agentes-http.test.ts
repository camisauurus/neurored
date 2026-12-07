import { describe, expect, it } from 'vitest'
import { crearAgentesHttp } from '../../src/modulos/agentes/http.ts'
import { primeraOracion, type EntradaAnalista } from '../../src/modulos/agentes/analista.ts'

const ENTRADA: EntradaAnalista = {
  nino: { inicial: 'T.' },
  disciplinaTerapeuta: 'terapia_ocupacional',
  pregunta: '¿Algo?',
  tipos: ['sesion'],
  estrategias: [],
  registros: [],
  hogar: [],
  hayDocente: false,
}

function fetchFalso(respuesta: () => Response | Promise<Response>) {
  const llamadas: { url: string; init: RequestInit }[] = []
  const f = (async (url: string, init: RequestInit) => {
    llamadas.push({ url, init })
    return respuesta()
  }) as unknown as typeof fetch
  return { f, llamadas }
}

describe('adaptador HTTP de agentes', () => {
  it('envía la clave compartida y devuelve el borrador', async () => {
    const { f, llamadas } = fetchFalso(() => Response.json({ borrador: null }))
    const { analista } = crearAgentesHttp({ url: 'http://127.0.0.1:8001/', clave: 'k'.repeat(32), fetch: f })
    expect(await analista.proponer(ENTRADA)).toBeNull()
    expect(llamadas[0]!.url).toBe('http://127.0.0.1:8001/analista/proponer')
    expect((llamadas[0]!.init.headers as Record<string, string>).authorization).toBe(`Bearer ${'k'.repeat(32)}`)
    expect(JSON.parse(llamadas[0]!.init.body as string)).toEqual(ENTRADA)
  })

  it.each([
    ['error HTTP', () => new Response('x', { status: 502 })],
    ['respuesta sin borrador', () => Response.json({ otro: 1 })],
    ['respuesta que no es JSON', () => new Response('<html>')],
    ['sin conexión', () => Promise.reject(new TypeError('fetch failed'))],
  ])('%s: error genérico sin detalles del servicio', async (_, respuesta) => {
    const { f } = fetchFalso(respuesta as () => Response)
    const { analista } = crearAgentesHttp({ url: 'http://127.0.0.1:8001', clave: 'k'.repeat(32), fetch: f })
    await expect(analista.proponer(ENTRADA)).rejects.toMatchObject({ codigo: 'desconocido' })
  })

  it('el Traductor exige los cuatro textos', async () => {
    const texto = { resumen: 'a', loQueVimos: 'b', loQueVamosAProbar: 'c', comoAyudarEnCasa: 'd' }
    const bien = crearAgentesHttp({ url: 'http://x', clave: 'k'.repeat(32), fetch: fetchFalso(() => Response.json({ texto })).f })
    expect(await bien.traductor.otraVersion({ disciplina: 'TO', texto })).toEqual(texto)
    const mal = crearAgentesHttp({ url: 'http://x', clave: 'k'.repeat(32), fetch: fetchFalso(() => Response.json({ texto: { ...texto, resumen: ' ' } })).f })
    await expect(mal.traductor.otraVersion({ disciplina: 'TO', texto })).rejects.toMatchObject({ codigo: 'desconocido' })
  })
})

describe('Orquestador por HTTP', () => {
  const entrada = {
    indicacion: { tipo: 'medicacion' as const, detalle: 'Cambio de horario.' },
    estrategias: [{ id: 'e1', disciplina: 'terapia_ocupacional', titulo: 'Pausas', descripcion: 'Un minuto.' }],
  }
  const con = (cuerpo: unknown) => crearAgentesHttp({ url: 'http://x', clave: 'k'.repeat(32), fetch: fetchFalso(() => Response.json(cuerpo)).f }).orquestador

  it('acepta un conflicto con una estrategia enviada, o ninguno', async () => {
    expect(await con({ conflicto: { estrategiaId: 'e1', sugerencia: ' Observar. ' } }).revisar(entrada)).toEqual({ estrategiaId: 'e1', sugerencia: 'Observar.' })
    expect(await con({ conflicto: null }).revisar(entrada)).toBeNull()
  })

  it.each([
    ['estrategia que no se le envió', { conflicto: { estrategiaId: 'e9', sugerencia: 'x' } }],
    ['sugerencia vacía', { conflicto: { estrategiaId: 'e1', sugerencia: ' ' } }],
    ['sugerencia demasiado larga', { conflicto: { estrategiaId: 'e1', sugerencia: 'x'.repeat(401) } }],
    ['sin campo conflicto', { otro: 1 }],
  ])('%s: error (el servicio de salud lo deja para revisión manual)', async (_, cuerpo) => {
    await expect(con(cuerpo).revisar(entrada)).rejects.toMatchObject({ codigo: 'desconocido' })
  })
})

describe('primeraOracion', () => {
  it('no corta en la inicial del niño o niña', () => {
    expect(primeraOracion('T. se calma cuando se mueve. Lo vimos tres veces.')).toBe('T. se calma cuando se mueve.')
    expect(primeraOracion('Mejor regulación. Dos.')).toBe('Mejor regulación.')
    expect(primeraOracion('Sin punto final')).toBe('Sin punto final')
  })
})
