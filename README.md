# Cesta 2.0 para iPhone y iPad

Cesta organiza listas de compras con fotos, precios y presupuestos en el dispositivo. El proyecto combina SwiftUI, WKWebView y recursos web locales. La versión de código es 2.0.0. La [fuente de SideStore](source.json) describe la última compilación publicada y solo se actualiza después de publicar una IPA nueva.

## Usar la app

- En **Inicio**, crea o edita listas con tienda y presupuesto. En Ajustes puedes elegir abrir directamente en Comprar.
- En **Comprar**, escribe «2 litros de leche, 3 limones» para añadir varios productos. Se admiten decimales con coma o punto. Añadir de nuevo el mismo nombre y unidad suma cantidades. Usa el editor para diferenciar presentaciones por marca o código.
- Al editar, elige precio por unidad o total del producto. El presupuesto corresponde a una compra. El indicador avisa al alcanzar el 80 % y el 100 % del importe en carrito. Los artículos sin precio se cuentan por separado y quedan fuera de los importes.
- En **Modo supermercado**, desliza a la derecha para cambiar el estado y a la izquierda para posponer. Usa **Ver pospuestos** para recuperarlos. Mantén pulsado un producto para editarlo o copiarlo a otra lista. La pantalla se mantiene encendida dentro de este modo mientras la app está activa.
- **Finalizar compra** permite revisar el total de cada artículo marcado en toda la lista, incluidos los ocultos por filtros. Los pendientes se conservan. **Limpiar** retira solo los comprados visibles, sin crear una compra.
- En **Historial**, revisa gastos por mes y tienda, compara precios unitarios y repite compras. Las sugerencias de reposición usan la frecuencia y el día de las compras locales.
- Para reordenar las secciones, arrastra su icono en Ajustes o usa las flechas. También puedes elegir tema claro, oscuro, de sistema o negro OLED, texto grande, movimiento reducido e iconos Jade, Menta o Violeta.

## Cámara, voz y Atajos

**Escanear** identifica un código de barras en una foto. Registra la primera vez el nombre y los detalles. El catálogo local reutiliza estos datos al volver a escanear. **Ticket** reconoce texto con Vision. Revisa las líneas y los precios antes de añadirlos al carrito, en especial descuentos y productos a granel. Para leer un ticket, cada línea debe terminar con un total de dos decimales.

**Dictar** solicita acceso al micrófono y usa reconocimiento local en español de México en equipos compatibles. Revisa el texto y pulsa Añadir. Si el reconocimiento local no está disponible, puedes escribir. En iOS 16 o posterior busca la acción **Añadir a la lista de compras** en Atajos o di «Añadir un producto a Cesta» para abrir la app con el producto.

## Datos y recuperación

Antes de instalar una actualización, conviene exportar un JSON desde Ajustes. Conserva el identificador de la instalación y evita desinstalar la app si quieres mantener el contenedor local.

La primera apertura lee `Documents/cesta_state.json` y `Documents/cesta_photos.json` de la versión anterior cuando existen. Mantiene los archivos anteriores y conserva sus precios como totales. Las escrituras nuevas usan SQLite en Application Support, con dos versiones del estado, originales y miniaturas en archivos individuales. Al arrancar se retiran los archivos sin referencias en ambas versiones. Las imágenes de catálogo están incluidas en la aplicación.

**Ajustes → Copia anterior** recupera el estado del guardado previo. Es una protección de un solo paso. Exportar crea una copia portátil con todas las listas, historial e imágenes. Importar comprueba el contenido y pide confirmación antes de reemplazar los datos. Si falla el guardado, reintenta o exporta una copia antes de cerrar la app.

## Compartir con la familia

1. En la lista activa, abre **Compartir → Enviar una copia** para entregar un JSON independiente. Quien lo abra puede añadirlo como lista nueva.
2. Para intercambiar cambios por iCloud Drive, usa **Crear en carpeta** y elige una carpeta dedicada en Archivos. Comparte esa carpeta con tu familia con permiso de edición. En el otro dispositivo, elige **Vincular archivo** y selecciona el JSON de la lista.
3. Pulsa **Sincronizar** en cada dispositivo antes y después de editar. La sincronización es manual y requiere que el proveedor de archivos haya actualizado su copia. Si Cesta detecta ediciones en ambos lados, mantiene una copia local separada y deja vinculada la versión compartida. Revisa ambas antes de continuar.

Solo se comparte la lista activa con tienda, presupuesto, códigos, cantidades, precios, notas y estados. Las fotos y el historial quedan fuera del intercambio. Los respaldos completos contienen información privada y no incluyen permisos de carpeta. Después de restaurar, vuelve a vincular las listas compartidas si lo deseas. Buscar fotos en internet abre el navegador externo.

## Instalación de una versión publicada

En SideStore añade la [fuente de Cesta](https://raw.githubusercontent.com/Rena148/cesta-ios/main/source.json). También puedes descargar la IPA desde [Releases](https://github.com/Rena148/cesta-ios/releases/latest) e instalarla desde Archivos. La versión estándar no incluye el widget.

## Desarrollo y pruebas

Abre [index.html](Cesta/Resources/index.html) en Chrome para probar la interfaz local. La vista web usa IndexedDB independiente del iPhone. Permite introducir códigos y texto de tickets manualmente. Los permisos de cámara y voz, el widget, el acceso persistente a Archivos y el almacenamiento SQLite se comprueban desde iOS.

En un equipo con Node 24 y Chrome instalados, ejecuta lo siguiente en la raíz del proyecto.

```sh
npm ci --ignore-scripts
npm test
```

En macOS con Xcode y XcodeGen, genera la variante estándar para iOS 15 o posterior.

```sh
xcodegen generate
xcodebuild -project Cesta.xcodeproj -scheme Cesta -sdk iphoneos -configuration Release CODE_SIGNING_ALLOWED=NO build
```

Para el widget, ejecuta `xcodegen generate --spec project-widget.yml`. Configura la firma del equipo, los identificadores de la app y la extensión, y el mismo App Group en ambas mediante `CESTA_GROUP`. Habilita la firma para una instalación de desarrollo. Esta variante comparte el nombre y los pendientes de la lista activa con WidgetKit.

El [flujo de GitHub Actions](.github/workflows/build-ipa.yml) ejecuta las pruebas de Node y Chrome, compila la variante con widget, prueba SQLite y WKWebView en simulador y empaqueta la aplicación estándar sin firmar. Solo publica desde main. El número de compilación proviene del flujo y la versión comercial se lee de la app generada.

Antes de distribuir, verifica en un iPhone la actualización con datos reales respaldados, la carga de fotografías, la salida a segundo plano, los permisos denegados, la cámara, el dictado, Siri, los iconos y la sincronización entre dos dispositivos. Para el widget, comprueba la actualización de pendientes en la instalación firmada con grupo compartido.
