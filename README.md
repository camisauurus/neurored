# neurored

[![CI](https://github.com/camisauurus/neurored/actions/workflows/ci.yml/badge.svg)](https://github.com/camisauurus/neurored/actions/workflows/ci.yml)
Propuesta para Proyecto Integrado: Neurored

## Probar NeuroRed con Docker

Con [Docker](https://docs.docker.com/get-docker/) instalado basta un comando en la raíz del repositorio:

```bash
docker compose up --build
```

Cuando termine de arrancar, abra **http://localhost:8088** (use `localhost`, no `127.0.0.1`: la API solo acepta peticiones de ese origen). La primera vez la base se llena con los datos ficticios de la semilla:

| Perfil | Correo | 2 pasos |
|---|---|---|
| Familia | `marcela@neurored.test` | — |
| Terapeuta | `daniela@neurored.test` | código de la app autenticadora con el secreto `JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP`, o el código de respaldo `NR-RESPALDO-01` |
| Docente | `rodrigo@neurored.test` | — |
| Salud | `soto@neurored.test` | igual que la terapeuta |
| Administración | `admin@neurored.test` | igual que la terapeuta |

Clave de todas las cuentas: `neurored-demo-2026`. Los correos (invitaciones, recuperación de contraseña) no se envían: aparecen con su enlace en `docker compose logs api`.

Son cuatro contenedores (`compose.yaml`): PostgreSQL 17, la API (migra y siembra al arrancar), el servicio de agentes en Python con el proveedor simulado y el frontend servido por nginx, que reenvía `/api` a la API en el mismo origen. Solo el puerto 8088 queda abierto (se eligió para no chocar con el 8080, que suelen ocupar Oracle o Tomcat; otro puerto: `NEURORED_PUERTO=9000 docker compose up`), y únicamente en la propia máquina. `docker compose down` lo detiene conservando los datos; `docker compose down -v` los borra y la próxima vez se vuelve a sembrar.

**Solo para demostración:** las claves de `compose.yaml` son públicas, la base usa el superusuario de PostgreSQL y no hay HTTPS. Para mostrarlo a otros equipos de la red local, quite `127.0.0.1:` del puerto en `compose.yaml` y defina `NEURORED_ORIGEN` con la dirección que se abrirá (por ejemplo `NEURORED_ORIGEN=http://192.168.1.20:8088 docker compose up`).

## Integración continua

En cada pull request y en cada push a `main`, GitHub Actions (`.github/workflows/ci.yml`) corre:

| Trabajo | Qué revisa |
|---|---|
| Agentes (Python) | Bandit (análisis estático de seguridad) y `pytest` con cobertura mínima del 80 % (proveedor simulado; incluye las entradas de inyección) |
| Backend | `typecheck`, pruebas unitarias e integración contra PostgreSQL 17 con cobertura mínima del 80 % de líneas (incluye el contrato backend ↔ agentes en Python) |
| Seguridad | `npm audit` del backend y del frontend (falla con vulnerabilidades altas o críticas) y gitleaks sobre todo el historial (secretos) |
| Frontend | `lint`, `build` y pruebas (incluye accesibilidad con axe) |
| Contrato frontend ↔ API | Levanta la API sobre una base recién sembrada y compara cada respuesta con los datos ficticios de las pantallas |
| Docker Compose | Construye y levanta los cuatro contenedores, revisa el frontend y la API por el mismo origen, repite el contrato a través del nginx y comprueba `/api/estado` y que reiniciar no duplica la semilla |

Solo usa datos ficticios y agentes simulados: no necesita secretos ni modelo de lenguaje.
