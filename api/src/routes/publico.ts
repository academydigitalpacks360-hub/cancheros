import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../db.js';
import { noEncontrado } from '../errores.js';
import { solicitarOtp, verificarOtp } from '../services/auth.js';
import { metodosEnApp, pasarela } from '../services/pasarelas/index.js';
import { FOTOS_SQL } from '../services/imagenes.js';
import { numeroCamiseta, posicion } from '../services/perfil.js';
import { config } from '../config.js';
import { paginaLegal } from '../services/legal.js';

const telefono = z.string().regex(/^\+[0-9]{8,15}$/, 'Usa el formato internacional, por ejemplo +573001234567');
const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Usa el formato AAAA-MM-DD');

export async function rutasPublicas(app: FastifyInstance) {
  /** Qué pasarela está activa y si el jugador elige el método en la app o en la pasarela. */
  /** Foto del cromo de un jugador. La URL lleva la versión, así que se puede guardar en caché. */
  app.get('/usuarios/:id/foto', async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { rows } = await pool.query(`select tipo, imagen from fotos_perfil where usuario_id = $1`, [id]);
    if (!rows[0]) throw noEncontrado('La foto');
    return reply
      .header('content-type', rows[0].tipo)
      .header('cache-control', 'public, max-age=31536000, immutable')
      .send(rows[0].imagen);
  });

  /** Foto de una cancha. Cada foto nueva tiene su propio id, así que se guarda en caché para siempre. */
  app.get('/fotos/:id', async (req, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { rows } = await pool.query(`select tipo, imagen from fotos_cancha where id = $1`, [id]);
    if (!rows[0]) throw noEncontrado('La foto');
    return reply
      .header('content-type', rows[0].tipo)
      .header('cache-control', 'public, max-age=31536000, immutable')
      .send(rows[0].imagen);
  });

  /** Datos que la app y el panel leen al abrir: soporte y documentos legales. Se cambian en el servidor sin publicar la app. */
  app.get('/config/app', async () => ({
    soporte_whatsapp: config.soporte.whatsapp || null,
    soporte_mensaje: 'Hola, necesito ayuda con Cancheros.',
    terminos_url: '/legal/terminos',
    privacidad_url: '/legal/privacidad',
    /** false = lanzamiento gratis: se reserva sin pagar en la app y no hay comisiones. */
    cobros_activos: config.cobrosActivos,
  }));

  app.get('/legal/:doc', async (req, reply) => {
    const { doc } = z.object({ doc: z.enum(['terminos', 'privacidad']) }).parse(req.params);
    return reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'public, max-age=3600').send(paginaLegal(doc));
  });

  app.get('/pagos/config', async () => ({ pasarela: pasarela().nombre, metodos: metodosEnApp() }));

  app.post('/auth/otp', async (req) => {
    const b = z.object({ telefono }).parse(req.body);
    return { enviado: true, ...(await solicitarOtp(b.telefono)) };
  });

  app.post('/auth/verificar', async (req) => {
    const b = z
      .object({
        telefono,
        codigo: z.string().length(6),
        nombre: z.string().trim().min(1).max(60).optional(),
        numero_camiseta: numeroCamiseta.optional(),
        posicion: posicion.optional(),
        acepta_terminos: z.boolean().optional(),
      })
      .parse(req.body);
    return verificarOtp(b.telefono, b.codigo, b.nombre, { numero: b.numero_camiseta, posicion: b.posicion, aceptaTerminos: b.acepta_terminos });
  });

  /** Buscar canchas cerca. Con ahora=true, solo las que tienen algo libre en las próximas 3 horas. */
  app.get('/canchas', async (req) => {
    const q = z
      .object({
        lat: z.coerce.number().min(-90).max(90),
        lng: z.coerce.number().min(-180).max(180),
        radio_km: z.coerce.number().positive().max(50).default(10),
        tipo: z.enum(['F5', 'F6', 'F7', 'F8', 'F9', 'F11']).optional(),
        ahora: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
      })
      .parse(req.query);
    const { rows } = await pool.query(
      `select ca.id, ca.nombre, ca.tipo, ca.techada, ca.precio_hora, ${FOTOS_SQL} as fotos,
              co.id as complejo_id, co.nombre as complejo, co.direccion,
              round((st_distance(co.ubicacion, p.geo) / 1000)::numeric, 1) as km,
              (select round(avg(estrellas)::numeric, 1) from resenas re where re.complejo_id = co.id) as calificacion,
              libres.franjas
         from (select st_setsrid(st_makepoint($2, $1), 4326)::geography as geo) p
         join complejos co on co.aprobado and co.activo and st_dwithin(co.ubicacion, p.geo, $3 * 1000)
         join canchas ca on ca.complejo_id = co.id and ca.activa and ($4::tipo_cancha is null or ca.tipo = $4)
         cross join lateral (
           select coalesce(jsonb_agg(jsonb_build_object('inicio', d.inicio, 'precio', d.precio,
                                                        'relampago', d.estado = 'relampago') order by d.inicio), '[]') as franjas
             from disponibilidad(ca.id, (now() at time zone co.zona_horaria)::date) d
            where d.estado in ('libre', 'relampago') and (not $5 or d.inicio < now() + interval '3 hours')
         ) libres
        where (not $5 or jsonb_array_length(libres.franjas) > 0)
        order by km, co.nombre, ca.nombre
        limit 50`,
      [q.lat, q.lng, q.radio_km, q.tipo ?? null, q.ahora],
    );
    return { canchas: rows };
  });

  app.get('/canchas/:id', async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const { rows } = await pool.query(
      `select ca.id, ca.nombre, ca.tipo, ca.techada, ca.superficie, ca.precio_hora, ca.duracion_min, ${FOTOS_SQL} as fotos,
              co.id as complejo_id, co.nombre as complejo, co.direccion, co.ciudad, co.telefono,
              st_y(co.ubicacion::geometry) as lat, st_x(co.ubicacion::geometry) as lng,
              co.anticipo_pct, co.cancelacion_gratis_horas
         from canchas ca join complejos co on co.id = ca.complejo_id
        where ca.id = $1 and ca.activa and co.aprobado and co.activo`,
      [id],
    );
    if (!rows[0]) throw noEncontrado('La cancha');
    return rows[0];
  });

  /** Franjas de un día. Sin fecha, usa el día de hoy en la zona horaria del complejo. */
  app.get('/canchas/:id/disponibilidad', async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const q = z.object({ fecha: fecha.optional() }).parse(req.query);
    const { rows } = await pool.query(
      `select d.inicio, d.fin,
              case when cv.id is not null then 'partido_abierto' when d.estado = 'en_pago' then 'ocupada' else d.estado end as estado,
              d.precio_lista, d.descuento_pct, d.precio,
              case when cv.id is not null then jsonb_build_object('id', cv.id, 'aporte', cv.aporte, 'cupos', cv.cupos, 'aceptados',
                (select count(*) from convocatoria_jugadores j where j.convocatoria_id = cv.id and j.estado = 'aceptado'))
              end as partido
         from canchas ca join complejos co on co.id = ca.complejo_id and co.aprobado and co.activo
         cross join lateral disponibilidad(ca.id, coalesce($2::date, (now() at time zone co.zona_horaria)::date)) d
         left join convocatorias cv on cv.reserva_id = d.reserva_id and cv.tipo = 'complejo' and cv.estado = 'abierta'
                                    and d.inicio > now()
        where ca.id = $1`,
      [id, q.fecha ?? null],
    );
    return { franjas: rows };
  });
}
