# Prueba de carga y estrés de NeuroRed (2026-12-13-antes, antes de optimizar la seguridad por filas)

Equipo: 12th Gen Intel(R) Core(TM) i5-1235U (12 hilos), 8 GB, win32 10.0.26300, Node v24.18.0.
Base de volumen (datos ficticios): 245 casos, 2.004 sesiones, 3.801 propuestas. API y base en el mismo equipo.
Meta RNF11: p99 < 2.000 ms y 0 errores en carga; ≥ 90 % de éxito en estrés. Cada escenario dura 15 s.

## Consultas con seguridad por filas (EXPLAIN ANALYZE, mediana de 5, como la terapeuta)

| Consulta | Filas | Tiempo (ms) |
|---|---:|---:|
| Q1 Lista de niños y niñas del terapeuta | 203 | 23,48 |
| Q2 Propuestas pendientes | 401 | 421,76 |
| Q3 Sesiones visibles para el terapeuta | 2.004 | 1.682,7 |
| Q4 Búsqueda de texto en los registros con permisos | 20 | 1.845,43 |

## Escenarios

| Escenario | Tipo | Conex. | Sol./s | p50 (ms) | p90 (ms) | p99 (ms) | Máx. (ms) | Errores | No 2xx | Éxito | Cumple |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Inicio de la familia | carga | 50 | 58 | 816 | 1003 | 1405 | 1535 | 0 | 0 | 100 % | Sí |
| Lista de 203 casos (terapeuta) | carga | 50 | 17 | 2735 | 2868 | 3404 | 3485 | 0 | 0 | 100 % | No |
| Plan vivo con historial | carga | 50 | 156 | 258 | 348 | 2530 | 2649 | 0 | 0 | 100 % | No |
| Pendientes del terapeuta | carga | 50 | 7 | 5240 | 7567 | 9726 | 9730 | 0 | 60 | 40 % | No |
| Mixto (5 perfiles y estado) | carga | 100 | 13 | 5227 | 6862 | 7196 | 7250 | 0 | 113 | 43,5 % | No |
| Estrés: mixto | estrés | 200 | 27 | 6288 | 7672 | 8387 | 8504 | 0 | 94 | 76,5 % | No |
| Estrés extremo: mixto | estrés | 400 | 53 | 5881 | 5888 | 6300 | 6463 | 0 | 726 | 9,3 % | No |

Generado por `npm run test:carga` (backend/scripts/carga.ts).
