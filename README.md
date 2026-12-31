# TeleQuoter v2

Cotizador y CRM para soluciones de telecomunicaciones: cableado estructurado (Panduit), fibra óptica, CCTV (Hikvision) y equipos activos (Ruijie).

Aplicación web estática (HTML, CSS y JavaScript sin compilación) con Firebase Authentication y Cloud Firestore. Se publica en GitHub Pages.

## Estructura

```
index.html            Página única: carga estilos, jsPDF y js/app.js
css/app.css           Sistema visual (modo claro/oscuro, responsive)
js/app.js             Arranque, login, navegación por secciones (#/inicio, #/cotizar…)
js/datos.js           Toda la comunicación con Firebase
js/almacen.js         Copia local de las colecciones, para gastar menos lecturas
js/estado.js          Sesión y datos en memoria
js/catalogo.js        Catálogo base de productos y precios
js/ordenes.js         Entregas, facturas y devoluciones de un pedido (funciones puras)
js/ventas.js          Ventas del mes y pendientes para Inicio (funciones puras)
js/calculos.js        Motor de cálculo, validación técnica y sugerencias (funciones puras)
js/pdf.js             PDF de la cotización
js/util.js            Utilidades: escapado HTML, formato COP, diálogos, avisos, iconos
js/vistas/*.js        Pantallas: inicio, cotizador, historial, pedidos, clientes, admin, stock
firestore.rules       Reglas de seguridad de Firestore
```

## Puesta en marcha

1. **Publicar las reglas de seguridad.** En Firebase Console → Firestore Database → Reglas, pega el contenido de `firestore.rules` y publica. Sin este paso los roles solo existen en la interfaz.
2. **Verificar el perfil del administrador.** En la colección `usuarios`, el documento con tu UID debe tener `rol: "admin"`. Los usuarios sin documento en `usuarios` ya no pueden entrar. Cada vendedor necesita `rol: "vendedor"`.
3. **Entrar una vez como administrador.** La primera vez se crea el contador global de cotizaciones (`config/consecutivo`), partiendo del número más alto ya usado. Hasta entonces los vendedores no pueden guardar cotizaciones.
4. En **Administración → Empresa y numeración**, completa los datos de la empresa (aparecen en el PDF) y las condiciones comerciales por defecto.

Los datos existentes (`cotizaciones`, `clientes`, `referencias`, `usuarios`) son compatibles con esta versión.

## Pedidos

Cuando el cliente acepta, abre la cotización y pulsa **Convertir en pedido**. Se crea un pedido con su propio número (`PED-001`, `PED-002`…) y una copia de los materiales y precios, y la cotización queda como **Ganada**.

- Cada cotización genera un solo pedido. Después de convertirla no se puede editar ni eliminar; para hacer cambios, duplícala.
- En **Pedidos** se registra la orden de compra, la fecha y el tipo de entrega. Los pedidos no se eliminan: se cancelan.
- Los pedidos se guardan en la colección `pedidos`. Si `firestore.rules` no está publicado con esa sección, convertir muestra "No tienes permiso para esta acción".

### Entregas, facturas y devoluciones

El pedido funciona como la orden de venta. Desde su detalle:

1. **Registrar entrega** (`ENT-001`), total o parcial. Cada entrega tiene su tipo: reclama en almacén, despacho local o remesa. El tipo y los datos de envío se pueden cambiar después.
2. **Facturar** (`FAC-001`), total o parcial. Solo se factura lo entregado. Es un registro de control interno, no una factura electrónica.
3. **Devolución** (`DEV-001`), total o parcial, desde el pedido o desde una factura. Lo ya facturado se descuenta del saldo de la factura. Con **Enviar reemplazo**, las unidades vuelven a quedar pendientes por entregar.

- El estado del pedido (entrega parcial, entregado, devuelto) se calcula solo con esas cantidades.
- Las entregas y facturas no se editan ni se borran: se anulan con un motivo y quedan en el historial. Una entrega facturada o una factura con devoluciones no se puede anular.
- Todo se guarda dentro del documento del pedido, así que abrirlo no gasta más lecturas. Los números salen de `config/consecutivoEntregas`, `consecutivoFacturas` y `consecutivoDevoluciones`.
- Las reglas impiden cambiar o borrar lo registrado y repetir números. Los topes de cantidades los comprueba la aplicación, no las reglas.
- Requiere publicar el `firestore.rules` de esta versión. Sin él, estas acciones muestran "No tienes permiso para esta acción".

### Stock

- **Inicio:** cada referencia del catálogo empieza con 50 unidades, o con 1.000 si su unidad es metros (`stockInicial` en `js/catalogo.js`). No se guarda nada hasta el primer movimiento. Los servicios y los ítems fuera del catálogo no llevan stock.
- **Entradas:** en **Administración → Stock → Registrar entrada** se anota lo que llega de los proveedores y se suma a lo que queda (10 + 50 = 60). También se puede importar un Excel con las columnas `referencia` y `stock`. Queda un historial en `entradas`.
- **Corregir:** el lápiz de cada referencia reemplaza lo que hay en bodega por un conteo físico, incluido lo apartado para pedidos sin entregar.
- **Verlo:** la columna **Stock** de cotizaciones y pedidos muestra lo disponible: bodega menos lo apartado en pedidos. Un ítem que no lleva stock muestra "—".
- **Cotizar no aparta material.** Crear el pedido lo aparta; entregar lo saca de bodega; cancelar el pedido libera lo pendiente; una devolución lo regresa a bodega, salvo que se indique que no.
- Si no alcanza, el pedido se crea igual (el disponible queda negativo), pero hay que indicar la **fecha estimada de llegada del material**. Se ve en el pedido, en la lista y en su PDF, y se puede cambiar.
- Se guarda en `existencias`, un documento por referencia, y solo se leen las referencias en pantalla. Importar cuesta una escritura por fila; el plan gratuito permite 20.000 al día.
- Los pedidos creados antes de este control se descuentan la primera vez que cambian.
- **Publica las reglas antes que la página:** sin permiso sobre `existencias`, convertir cotizaciones en pedidos falla.

## Inicio

- **Pedidos del mes:** total de los pedidos creados en el mes, sin los cancelados.
- **Facturado este mes:** facturas del mes sin las anuladas, menos las devoluciones registradas en el mes.
- **Por facturar:** lo entregado que aún no tiene factura. **Por entregar:** lo que falta en los pedidos abiertos. Ambos suman todos los meses.
- **Entregas pendientes** se ordena por la fecha de entrega del pedido y **Material por llegar** por su fecha de llegada estimada.
- **Poco stock** avisa cuando lo disponible baja a la quinta parte del stock inicial (10 unidades, o 200 m; `stockMinimo` en `js/catalogo.js`). Solo revisa hasta 150 referencias que los pedidos movieron en los últimos 90 días, y se actualiza cada hora o al pulsar **Actualizar**.
- Todos los valores incluyen IVA. El vendedor ve solo sus pedidos; el stock es de todo el equipo.

## Lecturas de Firestore

El plan gratuito tiene un límite diario de lecturas, y Firestore cobra una por documento descargado. `js/almacen.js` guarda en el navegador una copia de cotizaciones, pedidos, clientes y referencias, y después pide solo lo que cambió. La copia se borra al cerrar sesión.

- El catálogo se publica además comprimido en los documentos `_paquete` y `_paquete-0`, `_paquete-1`… de `referencias`, para que un equipo nuevo no lea miles de referencias una por una. Lo crea y actualiza la app cuando entra un administrador. No los edites; si se borran, se crean de nuevo leyendo todo el catálogo una vez.
- Toda escritura debe pasar por `js/datos.js` y actualizar la fecha de modificación (`actualizado_ms`, `actualizadoMs` o `fechaMs`). Si no, los demás equipos no ven la edición hasta que su copia vence.
- Si editas datos a mano en Firebase Console, pulsa **Actualizar** en Inicio o en el catálogo.

## Precios

Los cálculos usan el catálogo base de `js/catalogo.js`. Si el administrador guarda un precio para una referencia en **Administración → Catálogo de precios** (a mano o importando Excel/CSV), ese precio reemplaza al base automáticamente en las cotizaciones nuevas. Puedes exportar el catálogo, editar los precios en Excel y volver a importarlo: las referencias existentes se actualizan, no se duplican.

## Publicar cambios

Al fusionar en `main`, GitHub Pages publica en un par de minutos y basta con recargar la página para ver la versión nueva. `index.html` revisa todos los archivos antes de arrancar; si agregas uno a `js/`, súmalo a la lista `MODULOS` de `index.html`.

## Probar localmente

Los módulos de JavaScript no funcionan abriendo el archivo directamente. Usa un servidor local:

```
python3 -m http.server 8000
```

y abre http://localhost:8000.
