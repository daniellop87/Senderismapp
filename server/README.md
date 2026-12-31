# Puesta en marcha de la versión de pago

La app trae el cobro **apagado** (`js/config.js` → `pro.enabled: false`). No lo enciendas hasta completar esta lista.
Las pruebas impiden publicar con el cobro encendido y servicios gratuitos no aptos para vender.

## 1. Legal y alta (no se puede automatizar)
1. Consulta con una gestoría el alta de actividad (autónomo o sociedad) antes de cobrar.
2. Registra la marca y el dominio.
3. Rellena los huecos entre corchetes de `legal.html` y haz que lo revise alguien que sepa.

## 2. Tu servidor Ubuntu
Necesitas: Ubuntu 22.04 o posterior, el dominio apuntando a la IP del servidor (registro A) y los puertos 80 y 443 abiertos.

```bash
git clone https://github.com/daniellop87/Senderismapp.git
sudo bash Senderismapp/server/ubuntu/install.sh tudominio.com tu@correo.com
```

Instala nginx, Node, el certificado HTTPS y un temporizador que cada 5 minutos publica lo nuevo de la rama `main`,
**solo si pasan las pruebas**. Un tercer argumento cambia la rama. No toca otras webs que tengas en nginx.

- Ver publicaciones: `journalctl -u senderal-update -n 30`
- Publicar ya: `sudo systemctl start senderal-update`
- Cambia `publicUrl` en `js/config.js` por tu dominio.
- El temporizador ejecuta como root lo que haya en esa rama: protege tu cuenta de GitHub con verificación en dos pasos.
- Los datos de cada usuario están en el navegador y van ligados al dominio: quien venga de la web antigua debe
  hacer una copia de seguridad y restaurarla en la nueva.
- Si haces privado el repositorio, el servidor necesitará una clave de despliegue de solo lectura.

## 3. Proveedores que permitan uso comercial (`js/config.js` → `providers`)
| Qué | Ahora | Para vender |
|---|---|---|
| Tiempo y altitud | Open-Meteo gratis (**prohíbe uso comercial**) | Plan de pago; pon `weather: '/api/meteo'` y el secreto `OPEN_METEO_KEY` |
| Rutas | brouter.de (servidor de un voluntario) | BRouter propio en tu servidor (https://github.com/abrensch/brouter; necesita Java y varios GB para los datos de España) |
| Ruta de reserva y en coche | FOSSGIS y demo de OSRM | Servidor propio o proveedor |
| Buscador | Nominatim público (límites estrictos) | Proveedor de geocodificación o instancia propia |
| Puntos y rutas señalizadas | Overpass públicos | Instancia propia o extracto propio |
| Mapas | OSM, OpenTopoMap, CARTO, Esri… | Proveedor con licencia comercial **y descarga sin conexión** (`baseMaps`, `overlays`) |

El IGN publica sus mapas bajo CC BY 4.0: confirma las condiciones del servicio antes de usarlo en una app de pago.

`baseMaps` tiene la forma `{ topo: { name, url, subdomains, maxNative, attribution }, ... }`. Incluye siempre la clave `topo`.

## 4. Pagos (Paddle: actúa como vendedor y liquida el IVA)
1. Crea la cuenta, un producto y tres precios (anual con 7 días de prueba, mensual y pago único).
2. Aprueba tu dominio y copia el token de cliente y los ids de precio en `js/config.js` → `paddle`.

## 5. Servidor de licencias
```bash
node server/keys.mjs                      # la pública va en js/config.js → pro.publicKey
sudo nano /etc/senderal/api.env           # la privada y las claves de Paddle y Open-Meteo
sudo systemctl enable --now senderal-api
```
Permisos de la clave de Paddle: solo lectura de transacciones, suscripciones y ajustes.
(`worker.js` y `wrangler.toml` sirven como alternativa si algún día prefieres Cloudflare Workers.)

## 6. Probar y encender
Con `environment: 'sandbox'`, compra con una tarjeta de prueba, comprueba que se activa, cancela y comprueba que caduca.
Después cambia a producción y pon `pro.enabled: true`.

## Límites conocidos
- La comprobación está en el navegador: alguien con conocimientos puede saltársela. Para una app de este precio suele
  compensar; para evitarlo habría que mover las funciones de pago al servidor.
- El código de compra se puede compartir entre dispositivos sin límite. Limitarlo exige cuentas o una base de datos.
- En Google Play, vender dentro de la app exige su sistema de cobro o sus programas alternativos. La app actual no
  enlaza la compra: solo permite introducir un código.
