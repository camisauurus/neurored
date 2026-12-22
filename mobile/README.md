# NeuroRed para Android

App instalable de Android (Capacitor 9) que abre la versión en producción, `https://neurored.bot.cd`, con ícono propio, pantalla de inicio y sin la barra del navegador. La interfaz es la misma del frontend, que ya está pensada para celular (menú inferior). Por eso no hay un segundo código de pantallas, y todo cambio que se despliegue en el servidor aparece en la app sin reinstalarla.

## Qué agrega la app a la web

- **Descargas:** una WebView no descarga los enlaces `blob:` que usa la página (documentos del caso y reporte CSV). `app/src/main/assets/puente-neurored.js` los envía a la app, que los guarda en su carpeta privada (no en Descargas públicas, porque son datos clínicos) y los abre con el visor del teléfono. Los archivos se borran al volver a abrir la app.
- **Impresión:** `window.print()` (reporte mensual en PDF) abre el servicio de impresión de Android, desde donde también se guarda como PDF.
- **Sin conexión:** `www/sin-conexion.html` con un botón para reintentar.
- Los enlaces `tel:` y `mailto:` abren el teléfono y el correo.

El puente solo acepta mensajes del origen `https://neurored.bot.cd` (`WebViewCompat.addWebMessageListener`) y la app solo navega a ese dominio (`allowNavigation`).

## Compilar el APK

Necesita Android Studio (su JDK y el SDK de Android).

```powershell
npm install
npm run sync
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
cd android; .\gradlew.bat assembleDebug
```

El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`. Es un APK de depuración: se instala directamente en el teléfono, pero no sirve para Google Play (para eso hay que firmar un `assembleRelease` o un `bundleRelease` con una llave propia, que nunca se versiona).

## Instalar en el celular

1. Copia `app-debug.apk` al teléfono (cable USB, Drive o correo).
2. Ábrelo desde «Archivos». Android pedirá permitir «instalar apps desconocidas» para esa aplicación; acéptalo solo para esta instalación.
3. Abre «NeuroRed» e ingresa con tu cuenta.

Para cambiar la dirección del servidor, edita `server.url` y `allowNavigation` en `capacitor.config.json` y `ORIGENES` en `MainActivity.java`, y vuelve a compilar.
