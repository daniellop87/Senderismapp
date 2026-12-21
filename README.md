# Senderismapp

Web app (PWA, se instala en el móvil) para **planificar, seguir y grabar rutas de senderismo**, inspirada en las funciones del planificador de pago de Komoot y en Wikiloc. Sin cuentas, sin claves de API y sin servidor propio. Todo se guarda en el navegador.

## Funciones

**Planificador**
- Si el camino fácil da un rodeo desproporcionado (típico al subir a una cima por un sendero alpino), la app usa el sendero directo y lo avisa.
- Toca el mapa para poner inicio, destino y puntos intermedios. La ruta se **ajusta sola a senderos y caminos reales** de OpenStreetMap con [BRouter](https://brouter.de).
- Arrastra los marcadores, haz clic en la línea para insertar un punto o arrástrala para desviarla. Los puntos se pueden reordenar en la lista.
- Cada tramo puede ir **por caminos** o en **tramo libre** (línea recta, campo a través).
- Perfiles de enrutado: Senderismo (montaña), Paseo, Más corta, BTT, Gravel y Cicloturismo.
- **Hasta 4 rutas alternativas**, ruta **circular**, **ida y vuelta**, invertir, deshacer y rehacer (Ctrl+Z / Ctrl+Y).
- **Ruta circular automática**: eliges la distancia (3–40 km) y la app genera una vuelta por senderos que empieza y acaba en el mismo punto (el primero de la ruta, tu posición o el centro del mapa). «Otra variante» propone otra dirección. Evita los tramos de ida y vuelta por el mismo camino.
- **Menú del mapa** (mantén pulsado en el móvil o clic derecho): empezar aquí, añadir punto, ruta circular desde aquí, rutas cercanas, copiar coordenadas o cómo llegar en coche.

**Explorar en el mapa**
- Al abrir Explorar, el mapa muestra el trazado de todas las rutas del catálogo, coloreadas por dificultad. Los filtros se aplican también al mapa. Al tocar una ruta se abre su ficha con el botón «Abrir ruta».
- **Toca cualquier punto del mapa** para ver las rutas que pasan cerca, en un radio de 3 km: las del catálogo y las **rutas señalizadas de OpenStreetMap** (GR, PR, SL, caminos históricos…). Cada una se puede **ver** en el mapa o **abrir** para seguirla, con perfil, estadísticas y detección de si es circular.
- El botón **«Rutas señalizadas en esta zona»** dibuja todas las rutas señalizadas de la parte del mapa que estás viendo.

**Explorar: rutas clásicas de Cataluña**
- 18 rutas emblemáticas, 3 de ellas circulares, (Pica d'Estats, Pedraforca, Montserrat, Puigmal, Núria, Montseny, La Mola, Mont-rebei, Camí de Ronda, Aigüestortes, Montsant, Els Ports, Sant Pere de Rodes, Taga…) filtrables por **zona**, **qué hay en la ruta** (cimas, lagos, ríos y cascadas, refugios, miradores, bosque, playas, patrimonio, alta montaña), **tipo de recorrido** y **dificultad**.
- **Previsión del tiempo de los próximos 7 días** en cada ruta, con filtro **“solo rutas con buen tiempo ese día”**.
- Textos propios y puntos de OpenStreetMap. El trazado se calcula por los senderos al abrir la ruta.

**Fotos del camino**
- Haz una foto con la cámara o añádela desde la galería: queda colocada en el punto de la ruta donde se hizo, con su km y altitud.
- La ubicación sale de los datos GPS de la propia foto, del GPS del móvil o, en las rutas grabadas, de la hora de la foto. Si no hay forma de saberlo, tocas el mapa.
- Las fotos se ven como miniaturas en el mapa y como marcas en el perfil, y se abren en un visor (anterior/siguiente, ver en el mapa, recolocar, borrar). Se guardan en el propio navegador.

**Tipo de recorrido y cómo llegar**
- Cada ruta indica si es **circular**, de **ida y vuelta** o **lineal (solo ida)**. Se detecta analizando la traza.
- **Cómo llegar:** tramo **en coche** desde tu ubicación o desde un pueblo (OSRM), con el **aparcamiento (P)** donde se deja el coche, el tramo **a pie** hasta el inicio y la ruta. Cada tramo se dibuja con un estilo distinto en el mapa y hay enlace para abrirlo en el navegador del coche.
- Las rutas del catálogo indican el acceso real (coche, coche + cremallera, coche + taxi 4x4).

**Análisis de la ruta**
- Distancia, duración estimada según la forma física (Tobler + norma DIN 33466), desnivel positivo y negativo, altitud máxima y mínima.
- Dificultad: Fácil, Moderada, Difícil o Experto.
- Desglose de **tipos de vía**, **superficies** y **dificultad SAC (T1–T6)**. Al pasar el ratón por una categoría se resalta en el mapa y en el perfil.
- La línea del mapa se puede colorear por pendiente, tipo de vía, superficie o SAC.
- **Perfil de elevación interactivo**, sincronizado con el mapa. Arrastra sobre el perfil para medir un tramo.
- **Previsión del tiempo a lo largo de la ruta**: la hora y el punto por los que pasarás, a su altitud (Open-Meteo).
- **Luz del día**: con la hora de salida calcula el amanecer, la puesta de sol y la hora de llegada, avisa si llegarías de noche o con poco margen e indica la **hora límite para salir**.
- **Puntos de interés** junto a la ruta (fuentes, cimas, refugios, miradores, collados, cascadas…), con filtro por tipo (Overpass).

**Navegación y grabación**
- **Navegación** con GPS: distancia restante, hora de llegada, subida restante y **aviso con vibración si te sales de la ruta**.
- **Avisos por voz** (opcionales): salir y volver a la ruta, cada kilómetro con lo que queda y la subida restante, y la llegada.
- **Volver al inicio**: calcula el camino desde donde estás hasta el punto de salida (de la grabación o de la ruta) y te guía por él.
- **Grabación de tracks** con pausa. Mantiene la pantalla encendida (Wake Lock) y conserva la grabación si se recarga la página.

**Mapas y datos**
- Capas base: OpenTopoMap, OpenStreetMap, CyclOSM, **IGN España (MTN)**, **ortofoto PNOA**, satélite Esri y mapa oscuro.
- Capas superpuestas: rutas señalizadas de senderismo y BTT (Waymarked Trails) y sombreado del relieve.
- **Mapas sin conexión**: descarga el pasillo de mapa alrededor de la ruta. La app entera funciona sin cobertura.
- **Descargar la zona visible** del mapa para usarla sin conexión, además del pasillo de cada ruta.
- Guardar rutas, importar y exportar **GPX**, y compartir un enlace con la ruta.
- **Mis estadísticas**: rutas, kilómetros, desnivel acumulado, rutas grabadas, kilómetros por mes y la ruta más larga.

**Uso en el móvil**
- **Barra de navegación inferior** con las cuatro pestañas y controles del mapa al alcance del pulgar.
- Panel inferior **deslizante** con tres alturas (plegado, medio, completo). Su cabecera muestra siempre lo esencial de la ruta y la acción principal (Navegar, Buscar aquí, Iniciar grabación…).
- La ruta se organiza en **Resumen, Puntos, Terreno y Salida**, con el perfil de elevación dentro del panel. El mapa se encuadra en la zona que el panel deja libre.
- Los puntos se reordenan arrastrándolos con el dedo.
- Al navegar, la pantalla muestra solo el mapa, los datos arriba y los botones grandes abajo.
- Botón para **instalar la app** cuando el navegador lo permite, y consejos la primera vez que se abre.

**Actualización automática**
- Cada push a `main` publica la app en GitHub Pages (workflow `.github/workflows/deploy.yml`) y escribe en `version.json` el commit de git.
- La app compara esa versión con la suya al abrirse, cada 5 minutos y al volver a primer plano. Si hay una nueva, **se actualiza y se recarga sola**, conservando la ruta o pestaña que tenías abierta.
- Si estás navegando o grabando no recarga: muestra un aviso «Nueva versión» y se actualiza cuando lo pulses o cuando la app pase a segundo plano.
- En el pie del panel se ve la versión instalada y hay un botón «Buscar actualizaciones», que también avisa si en git hay cambios que aún se están publicando.

## Uso

Es una web estática sin compilación. Sírvela con cualquier servidor HTTP:

```bash
python3 -m http.server 8080
# abre http://localhost:8080
```

Para publicar, basta con hacer push a `main`: el workflow sella la versión (`tools/stamp.sh`) y la publica en la rama `gh-pages`, que es la que sirve GitHub Pages.

Para usar el GPS en el móvil hace falta **HTTPS**. Se puede publicar tal cual en GitHub Pages, Netlify, Cloudflare Pages, etc. Una vez abierta, “Añadir a pantalla de inicio” la instala como app.

## Estructura

| Fichero | Contenido |
|---|---|
| `index.html`, `css/app.css`, `css/mobile.css` | Interfaz minimalista en verde oscuro, adaptada a móvil |
| `js/app.js` | Lógica principal: mapa, edición, panel, navegación |
| `js/router.js` | Enrutado BRouter y clasificación de vías, superficies y SAC |
| `js/track.js` | Distancias, desnivel con histéresis, tiempos, dificultad |
| `js/profile.js` | Perfil de elevación en canvas |
| `js/services.js` | Búsqueda (Nominatim), tiempo (Open-Meteo), POIs (Overpass) |
| `js/recorder.js` | GPS, grabación y wake lock |
| `js/offline.js`, `sw.js` | Mapas sin conexión y service worker |
| `js/gpx.js`, `js/storage.js` | GPX y almacenamiento local |
| `js/catalog.js` | Catálogo de rutas clásicas de Cataluña |
| `js/photos.js` | Fotos (IndexedDB, redimensionado, lectura de GPS/fecha EXIF) |
| `js/access.js` | Ruta en coche hasta el inicio (OSRM, BRouter de reserva) |
| `js/osmroutes.js` | Rutas señalizadas de OpenStreetMap (Overpass) |
| `js/catalog-tracks.js`, `js/polyline.js` | Trazados precalculados del catálogo para el mapa |
| `js/update.js`, `js/version.js`, `version.json` | Detección de versiones nuevas y actualización automática |
| `js/sun.js` | Amanecer y puesta de sol |
| `.github/workflows/deploy.yml`, `tools/stamp.sh` | Publicación automática en GitHub Pages con la versión de git |

## Servicios usados

Todos son gratuitos y públicos, así que hay que respetar sus políticas de uso: BRouter (enrutado), OSRM (coche), Nominatim (máximo 1 petición por segundo, la app ya lo limita), Open-Meteo, Overpass y los servidores de teselas. Para un uso intensivo conviene montar tu propio servidor BRouter (`BROUTER_URL` en `js/router.js`).

Datos © colaboradores de OpenStreetMap (ODbL).
