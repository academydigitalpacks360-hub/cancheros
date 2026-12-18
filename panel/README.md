# Panel web del dueño (React + Vite)

Donde los dueños y administradores manejan su complejo desde el computador o el celular.

## Correrlo

1. Levanta la API (ver el README principal).
2. Instala y arranca:
   ```bash
   npm install
   ```
   ```bash
   npm run dev
   ```
   Queda en `http://localhost:5173`. Si la API no está en `http://localhost:3000`, crea un archivo `.env` con `VITE_API_URL=https://tu-api`.

Con los datos de ejemplo (`npm run seed` en `api/`), el dueño de prueba entra con el celular **300 000 0002**. En desarrollo, el código de verificación aparece en pantalla.

Para publicarlo, `npm run build` genera la carpeta `dist/`, que se sube a cualquier hosting estático (Vercel, Netlify, Cloudflare Pages…). En la API, agrega la dirección del panel a `CORS_ORIGIN`.

## Qué hace

| Pestaña | Para qué |
|---|---|
| **Agenda** | Todas las canchas por hora, día por día. Ocupación, ingresos, comisión y lo que le queda al dueño. Se actualiza sola cada 30 segundos. Al tocar una franja: registrar una reserva de WhatsApp o teléfono, bloquearla (mantenimiento, torneo), lanzarla como relámpago con descuento, o cancelar una reserva (con reembolso automático si pagaron por la app). |
| **Canchas y horarios** | Precio por hora y horario de cada día por cancha, ocultar una cancha de la app y agregar canchas nuevas. |
| **Ajustes** | Nombre, dirección y teléfono del complejo; porcentaje de anticipo y hasta cuándo se puede cancelar gratis. |

Si el dueño aún no tiene complejo, el panel le pide registrarlo primero. Un complejo nuevo queda en revisión hasta que un administrador lo apruebe (`POST /admin/complejos/:id/aprobar`).
