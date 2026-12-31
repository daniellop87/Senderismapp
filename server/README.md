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

## 4. Pagos (todo con Stripe)
Se usa **Stripe Managed Payments**: Stripe figura como vendedor, calcula y declara el IVA y atiende los pagos.
1. Activa Managed Payments en el panel de Stripe (España está entre los países admitidos).
2. Crea un producto con código fiscal de software para uso personal (p. ej. `txcd_10103000`) y tres precios:
   anual y mensual (recurrentes) y uno de pago único. Marca los tres como **impuesto incluido**: por defecto
   Stripe suma el IVA encima del precio.
3. Activa el portal de clientes (Billing → Customer portal) para cambiar la tarjeta y darse de baja.
4. Crea una clave restringida con escritura en Checkout Sessions y Customer portal, y lectura en
   Subscriptions, PaymentIntents y Charges.

Coste por venta según stripe.com/es (tarjeta europea estándar): 1,5 % + 0,25 € por el cobro, 3,5 % por Managed
Payments y 0,7 % en suscripciones. Con `STRIPE_MANAGED=false` te ahorras el 3,5 %, pero el IVA es cosa tuya.

## 5. Servidor de pagos y licencias
```bash
node server/keys.mjs                      # la pública va en js/config.js → pro.publicKey
sudo nano /etc/senderal/api.env           # la privada, la clave y los precios de Stripe y la clave de Open-Meteo
sudo systemctl enable --now senderal-api
```
(`worker.js` y `wrangler.toml` sirven como alternativa si algún día prefieres Cloudflare Workers.)

## 6. Probar y encender
Con la clave de pruebas (`sk_test_…`) y `pro.enabled: true` en un servidor de pruebas: compra con la tarjeta
`4242 4242 4242 4242`, comprueba que se activa, cancela desde la app y que caduca. Confirma que la prueba de 7 días
funciona con Managed Payments. Después pon las claves y precios reales.

- Si reembolsas una suscripción, **cancélala también** en Stripe: el reembolso solo no quita Pro.
- Si alguien pierde su código, está en el panel de Stripe: es el identificador de su sesión de pago (`cs_live_…`).

## Límites conocidos
- La comprobación está en el navegador: alguien con conocimientos puede saltársela. Para una app de este precio suele
  compensar; para evitarlo habría que mover las funciones de pago al servidor.
- El código de compra se puede compartir entre dispositivos sin límite. Limitarlo exige cuentas o una base de datos.
- En Google Play, vender dentro de la app exige su sistema de cobro o sus programas alternativos. La app actual no
  enlaza la compra: solo permite introducir un código.
