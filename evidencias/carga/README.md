# Evidencia: pruebas de carga, estrés y consultas con seguridad por filas

Informe 3, secciones 5.2.4 (optimización de consultas y pruebas de carga) y 5.4.3 (plan de pruebas);
requisito RNF11 (p99 < 2 s con volumen). Todos los datos son ficticios.

- `carga-2026-12-13-antes.{json,md}`: el código de `main` antes de optimizar (políticas RLS que
  evalúan la función de acceso por fila y `fechaHoraLocal` creando un `Intl.DateTimeFormat` por
  llamada). En ese archivo el escenario de 400 conexiones aún se llamaba «Estrés extremo».
- `carga-2026-12-13.{json,md}`: el mismo volumen y los mismos escenarios después de optimizar.

Equipo: Intel Core i5-1235U (12 hilos), 8 GB, Windows 11, Node 24, PostgreSQL 17; API y base en el
mismo equipo. Volumen: 245 casos (203 de la terapeuta de demostración), 2.004 sesiones y 3.801
propuestas (401 pendientes). 15 s por escenario.

## Consultas con RLS (EXPLAIN ANALYZE como la terapeuta, mediana de 5)

| Consulta | Filas | Antes (ms) | Después (ms) |
|---|---:|---:|---:|
| Q1 Lista de niños y niñas del terapeuta | 203 | 23,5 | 5,9 |
| Q2 Propuestas pendientes | 401 | 421,8 | 5,0 |
| Q3 Sesiones visibles para el terapeuta | 2.004 | 1.682,7 | 6,6 |
| Q4 Búsqueda de texto con permisos | 20 | 1.845,4 | 6,1 |

## Escenarios (autocannon)

| Escenario | Conex. | Sol./s antes | Sol./s después | p99 antes (ms) | p99 después (ms) | Éxito antes | Éxito después |
|---|---:|---:|---:|---:|---:|---:|---:|
| Inicio de la familia | 50 | 58 | 124 | 1.405 | 720 | 100 % | 100 % |
| Lista de 203 casos (terapeuta) | 50 | 17 | 127 | 3.404 | 577 | 100 % | 100 % |
| Plan vivo con historial | 50 | 156 | 255 | 2.530 | 395 | 100 % | 100 % |
| Pendientes del terapeuta | 50 | 7 | 55 | 9.726 | 1.114 | 40 % | 100 % |
| Mixto (5 perfiles y estado) | 100 | 13 | 130 | 7.196 | 1.780 | 43,5 % | 100 % |
| Estrés: mixto | 200 | 27 | 112 | 8.387 | 3.513 | 76,5 % | 100 % |
| Límite: mixto | 400 | 53 | 80 | 6.300 | 6.496 | 9,3 % | 87,9 % |

Lectura: después de optimizar, los cinco escenarios de carga cumplen RNF11 (p99 < 2 s, 0 errores) y
el de estrés con 200 conexiones responde el 100 %. Con 400 conexiones simultáneas desde un solo
equipo el servicio se degrada de forma controlada: responde el 87,9 % y el resto recibe error en vez
de quedar colgado (el pool tiene 10 conexiones y espera 5 s por una). Ese es el límite medido de esta
instalación; para más carga se escala el pool y se agregan instancias de la API.

## Qué se optimizó

1. `backend/db/migraciones/012_rls_optimizada.sql`: el conjunto de niños, niñas, planes, estrategias
   y tareas visibles se calcula una vez por consulta (subconsulta no correlacionada que PostgreSQL
   resuelve como tabla hash) en lugar de llamar a la función de acceso en cada fila; `nr_rol()` y
   `nr_usuario()` se evalúan una vez por consulta. La regla de acceso es la misma de
   `002_seguridad_filas.sql`: la prueba «Tabla 13» de `backend/test/int/informe3.test.ts` compara,
   para cada usuario de la semilla, los conjuntos nuevos con las funciones por fila.
2. `backend/src/modulos/auth/usuarios.ts`: el formateador de fechas de Chile se crea una sola vez. La
   prueba lo encontró: en la bandeja de pendientes (cientos de filas) bloqueaba el hilo de Node.
3. `backend/scripts/semilla-volumen.ts`: la base de volumen deja 2 propuestas pendientes por caso y el
   resto decididas, como en el uso real.

## Cómo repetirla

```
cd backend
npm run db:local -- start
npm run test:carga                 # después (estado actual); borra y recrea TEST_DATABASE_URL
npm run test:carga -- --antes      # sin la migración 012 (la corrección del formateador sigue aplicada)
```

El script se niega a usar la base de desarrollo (`DATABASE_URL`) y a correr en producción.
