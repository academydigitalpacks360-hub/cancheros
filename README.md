# Cancha Ya

App para reservar canchas sintéticas: los dueños publican sus canchas y horarios, los jugadores las apartan y pagan desde el celular.

```
prototipo/   Prototipo navegable (HTML) del lado del jugador y del panel del dueño
db/          Esquema PostgreSQL (migraciones) y datos de ejemplo
api/         Backend: Node.js + TypeScript + Fastify
app/         App móvil del jugador: Expo (React Native), ver app/README.md
panel/       Panel web del dueño: React + Vite, ver panel/README.md
```

## Cómo correrlo

Necesitas Node.js 22 y Docker.

```bash
docker compose up -d
```

```bash
cd api && npm install && cp .env.example .env
```

```bash
npm run migrate && npm run seed
```

```bash
npm run dev
```

La API queda en `http://localhost:3000`. Para las pruebas, crea una base aparte llamada `canchaya_test` y corre `npm test`. Las pruebas la borran y la recrean.

```bash
docker compose exec db psql -U canchaya -c "create database canchaya_test"
```

## Cómo funciona una reserva

1. **Apartar** (`POST /reservas`): la franja queda bloqueada 10 minutos para ese jugador. Cada jugador puede tener máximo 2 apartados sin pagar.
2. **Pagar** (`POST /reservas/:id/pagar`): anticipo (30 % por defecto, lo define cada complejo) o total. Con Mercado Pago o Wompi, el jugador paga en la página segura de la pasarela (Nequi, PSE, tarjeta) y el pago se confirma cuando llega el aviso firmado de la pasarela. Con la pasarela simulada, Nequi y tarjeta se aprueban al instante y PSE espera el aviso.
3. **Si no paga a tiempo**, el apartado vence y la franja se libera sola.
4. **Si el pago llega tarde** y otro jugador ya tomó la franja, el sistema devuelve el dinero automáticamente.

La regla de que **dos reservas nunca se cruzan** la garantiza la base de datos, con una restricción `EXCLUDE` sobre `(cancha_id, horario)`, no solo el código. Una prueba lanza 8 jugadores contra la misma franja al mismo tiempo y verifica que solo uno la obtiene.

## Endpoints

| | Ruta | Para qué |
|---|---|---|
| Público | `POST /auth/otp`, `POST /auth/verificar` | Entrar con el celular (código por SMS) |
| | `GET /canchas?lat&lng&radio_km&tipo&ahora` | Buscar canchas cerca; `ahora=true` muestra solo las libres en las próximas 3 h |
| | `GET /canchas/:id`, `GET /canchas/:id/disponibilidad?fecha` | Detalle y franjas del día con su precio |
| Jugador | `POST /reservas` → `POST /reservas/:id/pagar` | Apartar y pagar |
| | `POST /reservas/:id/soltar`, `POST /reservas/:id/cancelar` | Soltar un apartado o cancelar (reembolso según la política) |
| | `GET /me/reservas`, `POST /reservas/:id/resena` | Historial y calificación |
| | `PUT /me/ubicacion`, `POST /me/dispositivos` | Para recibir avisos de canchas relámpago |
| Dueño | `POST /complejos`, `POST /complejos/:id/canchas`, `PUT /canchas/:id/horarios` | Registrar el complejo, las canchas y los horarios |
| | `GET /dueno/complejos/:id/agenda?fecha`, `.../resumen?fecha` | Agenda del día; ocupación, ingresos y comisión |
| | `POST /dueno/canchas/:id/reservas` | Registrar una reserva de WhatsApp/teléfono, o un bloqueo |
| | `POST /dueno/reservas/:id/cancelar` | Cancelar con reembolso; con `relampago_pct` la relanza con descuento |
| | `POST /dueno/canchas/:id/relampago`, `DELETE /dueno/ofertas/:id` | Publicar o quitar una cancha relámpago |
| Admin | `GET /admin/complejos`, `POST /admin/complejos/:id/aprobar` | Aprobar complejos antes de que salgan en la app |
| | `GET /pagos/config` | Pasarela activa y si el método se elige en la app |
| Admin | `GET /admin/reembolsos`, `POST /admin/reembolsos/:id/hecho` | Devoluciones que hay que hacer a mano en la pasarela |
| Pasarela | `POST /webhooks/pagos/:pasarela` | Avisos de pago (`mercadopago`, `wompi` o `simulado`), cada uno con su firma |

Todos los errores responden `{ error, mensaje }` con un mensaje en español listo para mostrar en la app.

## Publicar para pruebas

Guía paso a paso (sin terminal) en [PUBLICAR.md](PUBLICAR.md): servidor y panel en Render (`render.yaml`), app con Expo (`app/eas.json` y la acción *App para el celular*). La variable `MODO_PRUEBAS=1` muestra el código de entrada en pantalla y permite pagos simulados; nunca debe estar activa en el lanzamiento.

## Pagos

Las pasarelas están en `api/src/services/pasarelas/`. Todas cumplen la misma interfaz (`tipos.ts`), y la activa se elige con la variable `PASARELA`:

| `PASARELA` | Cómo paga el jugador | Devoluciones |
|---|---|---|
| `simulado` | Elige Nequi, PSE o tarjeta en la app (solo desarrollo; prohibida en producción) | Automáticas |
| `mercadopago` | Checkout Pro: página de Mercado Pago. Aviso firmado con `x-signature`; el estado se consulta a Mercado Pago | Automáticas por API |
| `wompi` | Web Checkout: enlace firmado con la llave de integridad. Evento firmado con el secreto de eventos; se confirma consultando la transacción | A mano desde el panel de Wompi: quedan en `GET /admin/reembolsos` |

Garantías: el checkout vence junto con el apartado; si el aviso llega dos veces, no se cobra dos veces; si un pago llega cuando el horario ya lo tomó otro, o el jugador paga dos veces, se devuelve; si la pasarela falla al devolver, la devolución queda pendiente para el admin en vez de perderse.

**Para activarla** (las variables están en `api/.env.example`):

1. Crear la cuenta de comercio y copiar las llaves **de prueba**.
2. Mercado Pago: en *Webhooks*, poner la URL `https://<tu-api>/webhooks/pagos/mercadopago`, evento *Pagos*, y copiar la clave secreta a `MP_WEBHOOK_SECRET`. Wompi: en *Desarrolladores*, poner la URL de eventos `https://<tu-api>/webhooks/pagos/wompi`.
3. Hacer un pago de prueba de punta a punta en sandbox. Los adaptadores se escribieron sin acceso a la documentación de las pasarelas y se probaron con respuestas simuladas (`api/test/api.test.ts`), así que esta prueba es obligatoria antes de cobrar de verdad.

## Qué falta conectar para producción

- **Pagos**: ver la sección *Pagos* abajo. Falta probarlos en sandbox con llaves reales y, después, el pago automático a los dueños (*split* / marketplace).
- **SMS y push**: `api/src/services/mensajeria.ts` solo imprime en consola. Hay que conectarlo con Twilio o WhatsApp Business (códigos) y con Firebase Cloud Messaging (avisos).
- **Dividir el pago entre el equipo**: la tabla `participantes` ya existe, pero los endpoints quedan para la fase 2.
- **Tareas de fondo**: `server.ts` vence apartados y envía avisos con `setInterval`. Con varias instancias del servidor, pásalas a un solo worker o a `pg_cron`.
