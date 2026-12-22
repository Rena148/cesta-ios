# Cesta para iOS (compilación automática en GitHub, sin Mac)

Este proyecto empaqueta **Cesta (`v8`)** como una **app nativa real de iPhone (SwiftUI + `WKWebView`)** con:
- **Guardado nativo en `Documents/`** (no depende de la caché de Safari ni se borra al cerrar la app; incluso aparece en **Archivos → En mi iPhone → Cesta**).
- **100% offline** (HTML, estilos y 10 fotos base vienen dentro del `.ipa`).
- **Taptic Engine real** (vibración suave nativa en botones, dock y palomeo).
- **Hoja de compartir nativa** al exportar respaldos `.json`.
- **Enlaces externos seguros** (`Buscar foto (con internet)` abre Safari y no te atrapa dentro de la app).
- **Cámara, galería, pegar recortes transparentes PNG/WebP y `Quitar fondo`** incluidos.

---

## Paso 1: Compilar `Cesta.ipa` gratis usando GitHub (desde Windows)

1. Crea una cuenta gratuita en [github.com](https://github.com) si no tienes una.
2. Toca **New repository** (puedes ponerle nombre `cesta-ios` y elegir **Public** para tener minutos ilimitados gratis en macOS).
3. Sube los archivos de esta carpeta al repositorio *(puedes usar **Add file → Upload files** en la web de GitHub o **GitHub Desktop** en Windows)*.
   - **Muy importante:** asegúrate de que la carpeta oculta **`.github/workflows/build-ipa.yml`** también se suba en la raíz del repositorio. *(Si al subir por navegador no te deja arrastrar carpetas con punto, crea el archivo manualmente en GitHub: **Add file → Create new file** y escribe `.github/workflows/build-ipa.yml` pegando su contenido.)*
4. Ve a la pestaña **Actions** en tu repositorio → si no empezó solo, elige **Build Cesta IPA** → **Run workflow**.
5. Espera unos **2 a 4 minutos** a que termine en verde ✅.
6. Entra a esa ejecución completada, baja a **Artifacts** y descarga **`Cesta-iOS-IPA`** (contiene **`Cesta.ipa`**).

---

## Paso 2: Instalar `Cesta.ipa` con SideStore

1. Pasa el archivo **`Cesta.ipa`** a tu iPhone (por iCloud Drive, Google Drive, Telegram o cable USB) y guárdalo en **Archivos**.
2. Asegúrate de tener **SideStore** instalado (usando `iloader` en Windows, **Modo desarrollador** activo y **LocalDevVPN / WireGuard** conectada en Wi-Fi).
3. Abre **SideStore** → pestaña **My Apps** → toca el botón **`+`** arriba a la izquierda.
4. Selecciona **`Cesta.ipa`** → espera unos segundos a que la firme e instale.
5. Listo: aparecerá el ícono oscuro **Cesta** en tu pantalla de inicio, **100% offline y nativa**.
