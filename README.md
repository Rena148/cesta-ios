# Cesta para iOS (SideStore / AltStore)

App nativa de iPhone (**SwiftUI + `WKWebView`**) que empaqueta **Cesta (`v8`)** en modo oscuro estilo Apple, **100% offline**, con guardado permanente en `Documents/`, Taptic Engine real, exportación nativa y recorte de fondo no destructivo.

## Instalar en tu iPhone con SideStore

### Opción A — Desde la fuente de SideStore (1 toque)
1. Abre **SideStore** en tu iPhone (con Wi-Fi y `LocalDevVPN` / WireGuard activas).
2. Ve a **Sources** → toca **`+`**.
3. Pega este enlace:
   ```
   https://raw.githubusercontent.com/Rena148/cesta-ios/main/source.json
   ```
4. Busca **Cesta** y toca **FREE / GET** para instalarla.

### Opción B — Descargar el `.ipa` directo
1. Entra a la última versión en [Releases](https://github.com/Rena148/cesta-ios/releases/latest).
2. Descarga **`Cesta.ipa`** y guárdalo en **Archivos**.
3. Abre **SideStore → My Apps → `+`** y selecciona `Cesta.ipa`.

---

## Cómo se compila (sin Mac)
Cada cambio en `main` ejecuta automáticamente [build-ipa.yml](.github/workflows/build-ipa.yml) en un runner `macos-latest` de GitHub Actions:
1. Genera el proyecto Xcode desde [project.yml](project.yml) con `XcodeGen`.
2. Compila `Cesta.ipa` sin firmar.
3. Publica una nueva **Release** con `Cesta.ipa` adjunto.
4. Actualiza automáticamente **`source.json`** para SideStore.
