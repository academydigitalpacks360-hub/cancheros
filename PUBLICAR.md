# Cómo tener Cancheros en el celular para pruebas

Son 3 partes, en este orden: **el servidor**, **el panel del dueño** y **la app**. Las dos primeras se publican juntas en Render; la app se crea con Expo.

Todo esto es para **pruebas**: no se cobra dinero real y el código de entrada aparece en pantalla (no llega por SMS). Por eso, solo comparte los enlaces con personas de confianza.

---

## Paso 1 · Publicar el servidor y el panel (Render) · unos 15 minutos

1. Entra a **render.com** y crea una cuenta con el botón **GitHub** (usa la misma cuenta de GitHub donde está el proyecto `cancheros`).
2. Arriba a la derecha: **New** → **Blueprint**.
3. Si te lo pide, dale permiso a Render para ver el repositorio **cancheros**. Elígelo.
4. Render lee el archivo `render.yaml` y te muestra lo que va a crear:
   - `cancheros-db` (la base de datos)
   - `cancheros-api` (el servidor)
   - `cancheros-panel` (el panel del dueño)
5. Dale **Apply** (o **Deploy Blueprint**). Todo es del plan gratis; si te pide tarjeta, es para verificar la cuenta.
6. Espera a que los tres digan **Live** o **Available** (5 a 10 minutos).
7. Abre `cancheros-api` y copia su dirección (algo como `https://cancheros-api.onrender.com`). Pégala en el navegador y agrega `/salud` al final. Si ves `{"ok":true}`, el servidor funciona. **Guarda esa dirección**: la necesitas en el paso 3.

> Si Render te dice que el nombre `cancheros-api` ya existe y le pone otro (por ejemplo `cancheros-api-x1y2`), no pasa nada: solo usa la dirección que te muestre.

**Ojo con el plan gratis:** el servidor "se duerme" si nadie lo usa por 15 minutos; la primera vez que abras la app después puede tardar casi un minuto en responder. Y la base de datos gratis dura 30 días; luego hay que pasarla a un plan pago (unos 7 USD al mes) o crear otra.

## Paso 2 · Probar el panel del dueño

1. En Render, abre `cancheros-panel` y abre su dirección.
2. Entra con el celular de ejemplo del dueño: **3000000002**. El código aparece en pantalla.
3. Verás la agenda de "El Potrero", que viene con datos de ejemplo.

## Paso 3 · Crear la app para el celular (Expo) · unos 20 minutos

### 3.1 Cuenta de Expo y token
1. Crea una cuenta gratis en **expo.dev**.
2. Ve a tu perfil → **Access tokens** → **Create token**. Ponle de nombre `github` y cópialo.

### 3.2 Guardar el token en GitHub (es como una contraseña: va aquí, no en el chat)
1. En GitHub, abre el repositorio **cancheros** → **Settings** → **Secrets and variables** → **Actions**.
2. **New repository secret**. Nombre: `EXPO_TOKEN`. Valor: el token que copiaste. **Add secret**.

### 3.3 Lanzar la creación de la app
1. En el repositorio, pestaña **Actions** → a la izquierda **App para el celular** → botón **Run workflow**.
2. Plataforma: **android**. Dirección del servidor: la del paso 1 (si es igual a la que ya aparece, déjala).
3. **Run workflow**. Tarda 1 o 2 minutos en GitHub; cuando quede en verde, la app se sigue construyendo en Expo.
4. En **expo.dev** → proyecto **cancheros** → **Builds**, espera a que termine (10 a 20 minutos).

### 3.4 Instalar en Android
1. Abre ese build en **expo.dev** desde el celular (o escanea el código QR que muestra) y toca **Install**.
2. Android te pedirá permiso para "instalar apps desconocidas" del navegador: acéptalo. Es normal en apps de prueba que no vienen de Play Store.
3. Abre **Cancheros**, escribe tu número y usa el código que aparece en pantalla.

Para que amigos prueben, compárteles el enlace del build.

### iPhone
Apple no deja instalar apps de prueba sin su programa de desarrolladores (**99 USD al año**, developer.apple.com). Cuando lo tengas, avísame y dejamos lista la instalación con TestFlight.

---

## Qué probar
- **Como jugador (app):** buscar cancha, apartar, pagar (simulado), ver "Mis reservas", cancelar.
- **Como administrador (panel, celular 3000000001):** pestaña *Administración* para aprobar complejos nuevos. Ojo: en modo pruebas cualquiera puede entrar con ese número.
- **Como dueño (panel, celular 3000000002):** ver la reserva aparecer en la agenda, registrar una reserva de WhatsApp, cancelar una y lanzarla como "relámpago".
- Hazlo con dos celulares a la vez: si uno aparta una franja, en el otro debe verse ocupada.

## Si algo falla
Copia el mensaje de error (o una captura de pantalla) y envíamelo en el chat. Nunca pegues tokens, contraseñas ni llaves.

## Antes del lanzamiento real (no ahora)
- Quitar `MODO_PRUEBAS` en Render y conectar un servicio de SMS.
- Elegir pasarela (`PASARELA=mercadopago` o `wompi`) con sus llaves.
- Pasar la base de datos a un plan pago.
- Publicar en Play Store y App Store.
