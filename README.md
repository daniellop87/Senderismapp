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

**Explorar: rutas clásicas de Cataluña**
- 15 rutas emblemáticas (Pica d'Estats, Pedraforca, Montserrat, Puigmal, Núria, Montseny, La Mola, Mont-rebei, Camí de Ronda, Aigüestortes, Montsant, Els Ports, Sant Pere de Rodes, Taga…) filtrables por zona.
- Textos propios y puntos de OpenStreetMap. El trazado se calcula por los senderos al abrir la ruta.

**Análisis de la ruta**
- Distancia, duración estimada según la forma física (Tobler + norma DIN 33466), desnivel positivo y negativo, altitud máxima y mínima.
- Dificultad: Fácil, Moderada, Difícil o Experto.
- Desglose de **tipos de vía**, **superficies** y **dificultad SAC (T1–T6)**. Al pasar el ratón por una categoría se resalta en el mapa y en el perfil.
- La línea del mapa se puede colorear por pendiente, tipo de vía, superficie o SAC.
- **Perfil de elevación interactivo**, sincronizado con el mapa. Arrastra sobre el perfil para medir un tramo.
- **Previsión del tiempo a lo largo de la ruta**: la hora y el punto por los que pasarás, a su altitud (Open-Meteo).
- **Puntos de interés** junto a la ruta: fuentes, cimas, refugios, miradores, collados, cascadas… (Overpass).

**Navegación y grabación**
- **Navegación** con GPS: distancia restante, hora de llegada, subida restante y **aviso con vibración si te sales de la ruta**.
- **Grabación de tracks** con pausa. Mantiene la pantalla encendida (Wake Lock) y conserva la grabación si se recarga la página.

**Mapas y datos**
- Capas base: OpenTopoMap, OpenStreetMap, CyclOSM, **IGN España (MTN)**, **ortofoto PNOA**, satélite Esri y mapa oscuro.
- Capas superpuestas: rutas señalizadas de senderismo y BTT (Waymarked Trails) y sombreado del relieve.
- **Mapas sin conexión**: descarga el pasillo de mapa alrededor de la ruta. La app entera funciona sin cobertura.
- Guardar rutas, importar y exportar **GPX**, y compartir un enlace con la ruta.

## Uso

Es una web estática sin compilación. Sírvela con cualquier servidor HTTP:

```bash
python3 -m http.server 8080
# abre http://localhost:8080
```

Para usar el GPS en el móvil hace falta **HTTPS**. Se puede publicar tal cual en GitHub Pages, Netlify, Cloudflare Pages, etc. Una vez abierta, “Añadir a pantalla de inicio” la instala como app.

## Estructura

| Fichero | Contenido |
|---|---|
| `index.html`, `css/app.css` | Interfaz minimalista en verde oscuro, adaptada a móvil |
| `js/app.js` | Lógica principal: mapa, edición, panel, navegación |
| `js/router.js` | Enrutado BRouter y clasificación de vías, superficies y SAC |
| `js/track.js` | Distancias, desnivel con histéresis, tiempos, dificultad |
| `js/profile.js` | Perfil de elevación en canvas |
| `js/services.js` | Búsqueda (Nominatim), tiempo (Open-Meteo), POIs (Overpass) |
| `js/recorder.js` | GPS, grabación y wake lock |
| `js/offline.js`, `sw.js` | Mapas sin conexión y service worker |
| `js/gpx.js`, `js/storage.js` | GPX y almacenamiento local |
| `js/catalog.js` | Catálogo de rutas clásicas de Cataluña |

## Servicios usados

Todos son gratuitos y públicos, así que hay que respetar sus políticas de uso: BRouter (enrutado), Nominatim (máximo 1 petición por segundo, la app ya lo limita), Open-Meteo, Overpass y los servidores de teselas. Para un uso intensivo conviene montar tu propio servidor BRouter (`BROUTER_URL` en `js/router.js`).

Datos © colaboradores de OpenStreetMap (ODbL).
