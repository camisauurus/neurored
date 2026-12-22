package cl.inacap.neurored;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import androidx.core.content.FileProvider;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Set;
import org.json.JSONObject;

/**
 * App de Android de NeuroRed: muestra https://neurored.bot.cd (ver capacitor.config.json) y
 * agrega lo que una WebView no hace sola: guardar y abrir los archivos que la página descarga
 * (documentos del caso, reporte CSV) e imprimir (reporte mensual en PDF).
 * El puente solo acepta mensajes del origen de producción.
 */
public class MainActivity extends BridgeActivity {

    private static final Set<String> ORIGENES = Collections.singleton("https://neurored.bot.cd");
    private static final long MAX_BYTES = 30L * 1024 * 1024;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        limpiarDescargas();
        instalarPuente(getBridge().getWebView());
    }

    private void instalarPuente(WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            return; // WebView muy antigua: la página funciona igual, sin descargas ni impresión
        }
        WebViewCompat.addWebMessageListener(webView, "NeuroRedAndroid", ORIGENES,
                (view, mensaje, origen, esPrincipal, respuesta) -> atender(view, mensaje.getData()));
        WebViewCompat.addDocumentStartJavaScript(webView, leerPuente(), ORIGENES);
    }

    private String leerPuente() {
        try (InputStream in = getAssets().open("puente-neurored.js")) {
            byte[] b = new byte[in.available()];
            int n = in.read(b);
            return new String(b, 0, Math.max(n, 0), StandardCharsets.UTF_8);
        } catch (Exception e) {
            return "";
        }
    }

    private void atender(WebView view, String datos) {
        if (datos == null) return;
        try {
            JSONObject m = new JSONObject(datos);
            String tipo = m.optString("tipo");
            if ("guardar".equals(tipo)) {
                guardarYAbrir(m.optString("nombre"), m.optString("mime"), m.optString("datos"));
            } else if ("imprimir".equals(tipo)) {
                imprimir(view, m.optString("titulo", "NeuroRed"));
            }
        } catch (Exception e) {
            aviso("No se pudo completar la acción");
        }
    }

    /** Guarda en el almacenamiento privado de la app (no en Descargas públicas: son datos clínicos) y lo abre. */
    private void guardarYAbrir(String nombre, String mime, String base64) throws Exception {
        byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
        if (bytes.length == 0 || bytes.length > MAX_BYTES) {
            aviso("No se pudo descargar el archivo");
            return;
        }
        File carpeta = new File(getCacheDir(), "descargas");
        if (!carpeta.isDirectory() && !carpeta.mkdirs()) throw new IllegalStateException("sin carpeta");
        File archivo = new File(carpeta, nombreSeguro(nombre));
        try (FileOutputStream out = new FileOutputStream(archivo)) {
            out.write(bytes);
        }
        Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", archivo);
        String tipo = mime == null || mime.isEmpty() ? "application/octet-stream" : mime;
        Intent ver = new Intent(Intent.ACTION_VIEW).setDataAndType(uri, tipo)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivity(ver);
        } catch (ActivityNotFoundException sinVisor) {
            Intent compartir = new Intent(Intent.ACTION_SEND).setType(tipo)
                    .putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivity(Intent.createChooser(compartir, "Abrir o guardar " + archivo.getName()));
        }
    }

    private void imprimir(WebView view, String titulo) {
        runOnUiThread(() -> {
            PrintManager pm = (PrintManager) getSystemService(PRINT_SERVICE);
            if (pm == null) return;
            pm.print(titulo, view.createPrintDocumentAdapter(titulo), new PrintAttributes.Builder().build());
        });
    }

    private static String nombreSeguro(String nombre) {
        String n = nombre == null ? "" : nombre.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        if (n.isEmpty() || n.startsWith(".")) n = "archivo" + n;
        return n.length() > 120 ? n.substring(n.length() - 120) : n;
    }

    /** Los archivos abiertos no se acumulan: se borran al iniciar la app. */
    private void limpiarDescargas() {
        File[] viejos = new File(getCacheDir(), "descargas").listFiles();
        if (viejos != null) for (File f : viejos) f.delete();
    }

    private void aviso(String texto) {
        runOnUiThread(() -> Toast.makeText(this, texto, Toast.LENGTH_LONG).show());
    }
}
