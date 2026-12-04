# NeuroRed · Frontend

Aplicación web de NeuroRed para los cinco perfiles: persona cuidadora, terapeuta, docente/PIE, profesional de salud y administración de la fundación. Implementa las pantallas del prototipo en Figma (A01–A06, B01–B23, C01–C20, D01–D08, E01–E07, F01–F07 y G01–G03). Funciona en celular (desde 360 px) y en escritorio (1280 px).

> Todos los datos son **ficticios**. No se usan datos reales de niños, niñas ni familias.

## Tecnologías

React 19, Vite 8, TypeScript en modo estricto, Tailwind CSS 4, React Router 7, TanStack Query 5, Zod 4 y lucide-react. Las pruebas usan Vitest, Testing Library y axe-core, y el análisis estático usa oxlint.

## Instalación y uso

Requisitos: Node.js 22 o superior y npm.

```bash
cd frontend
npm ci          # instala las dependencias exactas de package-lock.json
npm run dev     # abre la app en http://localhost:5173
```

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Pruebas automáticas (servicios, permisos, pantallas, accesibilidad con axe, inactividad y formularios) |
| `npm run lint` | Análisis estático con oxlint |
| `npm run build` | Revisión de tipos y compilación a `dist/` |
| `npm run preview` | Sirve la compilación de `dist/` |

## Usuarios de prueba

Hay un usuario ficticio por perfil: Marcela P. (cuidadora), Daniela M. (terapeuta), Prof. Rodrigo A. (docente), Dra. Soto (salud) y Andrea R. (administración). Los correos, la clave y los códigos de verificación de prueba están en `src/api/mock/fixtures.ts`.

Los datos se guardan en el navegador (`localStorage`) para que el ciclo se pueda demostrar completo. Para volver al estado inicial, ejecute en la consola del navegador:

```js
localStorage.removeItem('neurored:mock-db:v4')
```

## Estructura

```
src/
  api/          types.ts (modelo de datos), client.ts (servicios), mock/ (datos ficticios y reglas de acceso)
  app/          rutas, guardias por rol (denegar por defecto) y pantalla raíz
  components/   ui/ (botones, tarjetas, diálogos…) y layout/ (menú inferior en celular, barra lateral en escritorio)
  features/     auth, familia, terapeuta, docente, salud, admin, estados y comun
  lib/          fechas y utilidades
```

## Conexión con la API

Las pantallas solo usan el objeto `api` de `src/api/client.ts`. Hoy responde con datos ficticios (`src/api/mock`), que aplican las mismas reglas que la API:
- vínculo y consentimiento vigentes;
- denegar por defecto;
- datos agregados con grupos de 5 o más.

Para usar la API de Node.js:
1. Implemente los mismos servicios en `src/api/http/`.
2. Inicie la app con `VITE_USE_MOCKS=false`.

Con la API real, el token de acceso se guarda solo en memoria y nunca en `localStorage` ni en `sessionStorage`.

## Accesibilidad

Esta versión cumple WCAG 2.2 AA:
- **Revisión con axe-core**: 0 errores en todas las pantallas, en escritorio y en celular.
- **Navegación por teclado**: incluye el enlace "Saltar al contenido" y un foco siempre visible.
- **Áreas de toque**: miden 44 px o más.
- **Color**: nunca es la única señal; los botones de resultado llevan texto.
- **Inactividad**: la sesión se cierra tras 15 minutos sin uso.
