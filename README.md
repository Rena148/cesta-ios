# Cesta 2.5 para iPhone y iPad

Cesta organiza listas de compras con fotos, precios y presupuestos en el dispositivo. El proyecto combina SwiftUI, WKWebView y recursos web locales. La versión de código es 2.5.1. La [fuente de SideStore](source.json) describe la última compilación publicada y solo se actualiza después de publicar una IPA nueva.

## Usar la app

- Las fotos altas de productos como champús y rastrillos reciben más espacio automáticamente. En la lista toca la foto para verla completa o el nombre para editar. Usa **Ampliar 2×** y desliza para revisar los detalles. **Cerrar** te devuelve a la misma pantalla. También puedes ampliar fotos desde el escáner, el editor, la ficha de producto y el historial. Si elegiste **Llenar** para un recorte, elige **Centrar** en el editor para recuperar el encuadre completo.
- En **Inicio**, crea o edita listas con tienda y presupuesto. En Ajustes puedes elegir abrir directamente en Comprar.
- En **Comprar**, escribe «2 litros de leche, 3 limones» para añadir varios productos. Se admiten decimales con coma o punto. Añadir de nuevo el mismo nombre y unidad suma cantidades. Usa el editor para diferenciar presentaciones por marca o código.
- Al editar, elige precio por unidad o total del producto. El presupuesto corresponde a una compra. El indicador avisa al alcanzar el 80 % y el 100 % del importe en carrito. Los artículos sin precio se cuentan por separado y quedan fuera de los importes.
- En **Modo supermercado**, desliza a la derecha para cambiar el estado y a la izquierda para posponer. Usa **Ver pospuestos** para recuperarlos. Mantén pulsado un producto para editarlo o copiarlo a otra lista. La pantalla se mantiene encendida dentro de este modo mientras la app está activa.
- **Finalizar compra** permite revisar el total de cada artículo marcado en toda la lista, incluidos los ocultos por filtros. Los pendientes se conservan. **Limpiar** retira solo los comprados visibles, sin crear una compra.
- En **Historial**, revisa gastos por mes y tienda, compara precios unitarios y repite compras. Las sugerencias de reposición usan la frecuencia y el día de las compras locales.
- Para reordenar las secciones, arrastra su icono en Ajustes o usa las flechas. También puedes elegir tema claro, oscuro, de sistema o negro OLED, texto grande, movimiento reducido e iconos Jade, Menta o Violeta.

## Escanear en Estados Unidos

1. En **Comprar**, **Modo supermercado** o el editor, toca **Escanear**. En equipos compatibles con iOS 16 o posterior, elige **Escanear en vivo**. Centra el código y mantén el teléfono quieto medio segundo. Si dos códigos están igual de cerca, mueve el teléfono hacia uno o toca el que quieres. También puedes tomar o elegir una foto, escribir el código o pegar un enlace de producto.
   - **Estantes de Walmart EE. UU.** Centra el QR y deja visibles el nombre y el precio completo a la izquierda. Para las etiquetas `w-mt.co/q/`, Cesta intenta leer ambos en el dispositivo al capturar la imagen. Si identifica un único importe claro con signo de dólar y centavos, lo propone en el campo vacío. Revisa siempre el producto y el precio antes de guardar.
   - **Consultar en Walmart** envía únicamente el identificador corto a `w-mt.co` para obtener el número de artículo. Puedes activar **Consultar en línea al escanear** una vez para automatizarlo. La consulta no requiere iniciar sesión ni abre el navegador. El precio procede del texto visible en la etiqueta. La consulta del QR no devuelve el precio de caja de tu sucursal.
   - Si necesitas foto y descripción, usa **Leer barras para buscar foto y descripción** en la ficha del QR. Revisa el precio al cambiar al código del envase. El QR y el UPC son identificadores distintos. Si ya guardaste el UPC, escanea la etiqueta desde el editor del producto para conservarlo.
2. Para identificar un UPC, EAN o GTIN nuevo, usa **Consultar en línea** o activa **Consultar en línea al escanear** en el dispositivo. Cesta consulta el código en [UPCitemdb](https://devs.upcitemdb.com/) y, si faltan datos, en [Open Food Facts](https://world.openfoodfacts.org/data) (datos ODbL, fotos CC BY-SA). Puede descargar la foto de los servidores de imágenes de los proveedores y las tiendas. Tus fotos, listas y ubicación se quedan aquí. Cesta reutiliza resultados durante 15 minutos.
   - Comprueba la foto, descripción y presentación. La información puede estar en inglés, faltar o pertenecer a un empaque anterior. Usa **Quitar foto** o **Continuar sin foto** si es necesario. En **Editar detalles** puedes corregir la descripción o usar tu propia imagen.
   - Al guardar, Cesta conserva en el dispositivo una copia de la imagen y la descripción para consultas sin conexión. El respaldo completo incluye ambas. El intercambio de una sola lista excluye fotos y descripciones.
3. Revisa la tienda de consulta. Cesta reconoce la tienda de la lista y usa Walmart EE. UU. por defecto. La selección en la ficha sirve para consultar y no cambia la tienda de la lista. El buscador abre el sitio de Walmart, Costco, Amazon, Best Buy o Newegg. Para Woot abre una búsqueda en Google limitada a sus ofertas. Se admiten QR con enlaces de producto compatibles y GS1 Digital Link. Un enlace de tienda no siempre contiene un UPC. Cesta solo abre la página al tocar el enlace.
4. Para leer el precio y el código en una sola foto, elige **Escanear → Etiqueta · código y precio**. Encuadra la etiqueta completa del estante. Toca el precio de venta del envase y comprueba los centavos, la presentación y las promociones. Si la etiqueta solo contiene un código interno, revisa o escribe el nombre. Si ya escaneaste el envase, pulsa **Leer etiqueta** en su ficha o escribe el precio. El reconocimiento se hace en el dispositivo.
5. El UPC identifica el artículo. Para consultar precios locales puedes usar el [escáner de Walmart](https://www.walmart.com/cp/check-a-price/8525999) o [Warehouse Tools de Costco](https://www.costco.com/f/-/costco-app). Las ofertas web de los últimos 30 días y los precios pagados en otras compras son referencias que pueden diferir del importe en caja. **Usar como estimado** permite reutilizar el precio anterior. Cesta no convierte divisas.
6. Confirma la cantidad y elige **Poner en el carrito** o **Agregar a la lista**. Al finalizar la compra revisa sucursal, fecha, cantidades y totales. Puedes usar el ticket en lugar de finalizar el carrito. Guarda cada compra una sola vez.

## Mi catálogo y abreviaturas de Walmart

En **Inicio → Mi catálogo** puedes buscar tus listas y compras por nombre, abreviatura o código. Cada ficha muestra las fotos y descripciones disponibles, las visitas, los precios por unidad y el promedio de días entre fechas de compra distintas. Puedes indicar sabor o tamaño en **Presentación**. Las fichas con distintos códigos se mantienen separadas. Sin código, Cesta distingue nombre, unidad y nota. Para distinguir dos sabores, utiliza sus códigos o anota el sabor en cada producto al crearlo.

1. Agrega «Crema para café» a la lista activa. Puedes marcarla en el carrito. Si vas a usar el ticket, espera para guardar la compra hasta tener el recibo.
2. Abre **Ticket → Revisar compra** y comprueba que la tienda sea Walmart. Con **Solo mi lista**, una coincidencia única de código exacto queda seleccionada. En **Por confirmar** verás las propuestas de confianza media (abreviaturas aprendidas, nombres coincidentes o códigos parciales) y baja (parecidos basados en vocabulario habitual en inglés y español). Si hay varias opciones, elige la presentación correcta. Los artículos restantes se pueden vincular en **Fuera de mi compra**.
3. Por ejemplo, si aparece «GV FR VAN CRM», pulsa **Vincular con Crema para café** o elige la ficha a mano. Comprueba la cantidad y el importe. Deja marcada la casilla **Recordar** y pulsa **Guardar mi compra**. Cesta aprende solo las líneas vinculadas y guardadas. Si vuelves a comprar el producto, agrégalo a la lista activa desde el catálogo o Habituales.
4. Puedes añadir nombres del ticket u olvidarlos desde la ficha. Si dos presentaciones comparten una abreviatura, revisa cuál compraste. Un código válido incompatible requiere corregir el texto o elegir otra ficha. Un nombre aprendido sirve para reconocer el artículo, mientras que la descarga de fotos requiere un código válido.

Las abreviaturas de Walmart y las etiquetas de presentación se guardan localmente, se incluyen en el respaldo completo y quedan fuera de las listas compartidas. El aprendizaje funciona sin conexión. No se deducen abreviaturas a partir de tickets antiguos.

Al comparar precios, Cesta separa los códigos y las unidades. Para artículos sin código utiliza el nombre, la unidad y la nota. La lectura de tickets agrupa versiones equivalentes de un UPC aunque tengan ceros de relleno e intenta reunir nombres, códigos e importes que quedaron en líneas separadas. Revisa los productos y el subtotal familiar antes de guardar.

## Fotos sin fondo

Las fotos nuevas del escáner, la cámara y la galería se recortan en el dispositivo. Cesta conserva la transparencia de las imágenes que ya vienen recortadas. En equipos compatibles con iOS 17 o posterior, Vision detecta los objetos del primer plano. Si no puede separarlos, Cesta intenta quitar fondos lisos desde los bordes. Si no identifica un contorno fiable, conserva la foto.

Para fotos anteriores, abre **Ajustes → Fotos sin fondo → Recortar**. Se procesan las fotos de todas tus listas, incluidas las de ejemplo. Puedes cerrar el panel para detener el proceso y conservar lo ya hecho.

Toca un producto para **Ver original** o **Restaurar** y guarda los cambios. Cesta conserva la versión original que almacenó en la app. Para ajustar un recorte, usa **Fondo liso**, mueve **Tolerancia** y prueba **Suave**. Los envoltorios transparentes y los envases blancos sobre blanco pueden requerir una nueva foto sobre una superficie de otro color.

## Cámara, voz y Atajos

En **Modo supermercado → Ticket**, toma o elige una foto que incluya el texto completo del recibo, con sucursal, artículos, subtotal y fecha. Vision reconoce el texto en el dispositivo. También puedes pegarlo o corregirlo. Cada artículo debe incluir un importe con dos decimales. Cesta intenta leer la sucursal y la fecha de Walmart EE. UU. y agrupa artículos repetidos.

**Solo mi lista** está activado por defecto para los tickets familiares. Elige una lista con tus artículos antes de abrir el ticket. Pulsa **Revisar compra**. Revisa las coincidencias y abre **Fuera de mi compra** para vincular los artículos con nombres abreviados o códigos incompletos. Si el ticket incluye más unidades de las previstas, Cesta propone tu cantidad y reparte el importe proporcionalmente. Comprueba el reparto, los descuentos y los productos a granel. Los impuestos y pagos quedan fuera del cálculo. **Guardar mi compra** registra tu parte y conserva los demás artículos en la lista. Para registrar el ticket completo, desactiva el filtro antes de revisarlo.

**Buscar fotos y descripciones al guardar** usa los códigos válidos de los productos elegidos. Cesta reutiliza fotos y descripciones locales y puede consultar UPCitemdb y Open Food Facts para completar los datos que falten. Puedes desactivar la consulta o pulsar **Guardar sin esperar**. Si faltan datos, escanear el envase al preparar la lista facilita la identificación. El reconocimiento del ticket y el filtro funcionan sin conexión.

En **Inicio → Ver historial → Mi Walmart** aparecen los tickets guardados con **Solo mi lista** y las compras finalizadas desde el carrito con Walmart como tienda. Puedes ver los totales por mes y por visita, la fecha, sucursal, productos, cantidades por unidad y precios. Los tickets anteriores a la versión 2.3 y los guardados sin filtro siguen en **Todas**. Las nuevas compras conservan las imágenes y descripciones en el historial aunque retires el producto de la lista.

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
