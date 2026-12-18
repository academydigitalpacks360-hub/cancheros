# Cancha Ya

App para reservar canchas sintéticas: los dueños publican sus canchas y horarios, los jugadores las apartan y pagan desde el celular.

```
prototipo/   Prototipo navegable (HTML) del lado del jugador y del panel del dueño
db/          Esquema PostgreSQL (migraciones) y datos de ejemplo
api/         Backend: Node.js + TypeScript + Fastify
app/         App móvil del jugador: Expo (React Native), ver app/README.md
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
2. **Pagar** (`POST /reservas/:id/pagar`): anticipo (30 % por defecto, lo define cada complejo) o total. Nequi y tarjeta se aprueban al instante. PSE devuelve un enlace de pago y se confirma cuando llega el webhook de la pasarela.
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
| Pasarela | `POST /webhooks/pagos` | Confirmación de pagos (firmada con HMAC) |

Todos los errores responden `{ error, mensaje }` con un mensaje en español listo para mostrar en la app.

## Qué falta conectar para producción

- **Pagos**: `api/src/services/proveedorPagos.ts` trae una pasarela simulada. Hay que implementar la misma interfaz con Wompi o Mercado Pago, idealmente en modo *split*, para que la comisión y el pago al dueño se separen solos.
- **SMS y push**: `api/src/services/mensajeria.ts` solo imprime en consola. Hay que conectarlo con Twilio o WhatsApp Business (códigos) y con Firebase Cloud Messaging (avisos).
- **Panel web del dueño**: la API ya tiene todas las rutas; falta la interfaz (el prototipo muestra cómo se vería).
- **Dividir el pago entre el equipo**: la tabla `participantes` ya existe, pero los endpoints quedan para la fase 2.
- **Tareas de fondo**: `server.ts` vence apartados y envía avisos con `setInterval`. Con varias instancias del servidor, pásalas a un solo worker o a `pg_cron`.
