import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, tx } from '../db.js';
import { AppError, noEncontrado, prohibido } from '../errores.js';
import { autenticar } from '../services/auth.js';
import { config } from '../config.js';
import { estadisticasDe } from '../services/estadisticas.js';
import { agregarFotoCancha, quitarFotoCancha } from '../services/imagenes.js';
import { cerrarPorReserva, cobrosDeDueno, convocarComplejo } from '../services/convocatorias.js';
import { cancelarPorDueno, duenoDeCancha, lanzarRelampago, reservaManual } from '../services/reservas.js';

const uuid = z.object({ id: z.string().uuid() });
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Usa HH:MM');
const fechaQ = z.object({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() });
const horarios = z
  .array(z.object({ dia_semana: z.number().int().min(0).max(6), abre: hora, cierra: hora }))
  .max(7);
const inicio = z.string().datetime({ offset: true });

async function duenoDeComplejo(usuarioId: string, complejoId: string) {
  const { rows } = await pool.query(`select dueno_id from complejos where id = $1`, [complejoId]);
  if (!rows[0]) throw noEncontrado('El complejo');
  if (rows[0].dueno_id !== usuarioId) throw prohibido();
}

/**
 * UPDATE con solo los campos enviados. Los nombres de columna vienen de un esquema
 * zod fijo (nunca del usuario), así que es seguro ponerlos en el SQL.
 */
async function actualizar(tabla: 'complejos' | 'canchas', id: string, campos: Record<string, unknown>) {
  const claves = Object.keys(campos).filter((k) => campos[k] !== undefined);
  if (!claves.length) return;
  await pool.query(
    `update ${tabla} set ${claves.map((c, i) => `${c} = $${i + 2}`).join(', ')} where id = $1`,
    [id, ...claves.map((c) => campos[c])],
  );
}

/** Franjas del día con quién reservó cada una. */
const AGENDA_SQL = `
  select ca.id as cancha_id, ca.nombre as cancha, ca.tipo, d.inicio, d.fin, d.estado, d.precio_lista,
         d.descuento_pct, d.precio, d.oferta_id, r.id as reserva_id, r.codigo, r.origen, r.pagado, r.precio_total, r.estado as reserva_estado,
         (select jsonb_build_object('id', cv.id, 'cupos', cv.cupos, 'estado', cv.estado, 'aporte', cv.aporte,
                   'aceptados', (select count(*) from convocatoria_jugadores j where j.convocatoria_id = cv.id and j.estado = 'aceptado'))
            from convocatorias cv where cv.reserva_id = r.id and cv.estado <> 'cerrada') as convocatoria,
         coalesce(nullif(u.nombre, ''), r.nombre_contacto) as cliente, co.comision_pct, r.jugador_id
    from canchas ca join complejos co on co.id = ca.complejo_id
    cross join lateral disponibilidad(ca.id, coalesce($2::date, (now() at time zone co.zona_horaria)::date)) d
    left join reservas r on r.id = d.reserva_id
    left join usuarios u on u.id = r.jugador_id
   where ca.complejo_id = $1
   order by ca.nombre, d.inicio`;

export async function rutasDueno(app: FastifyInstance) {
  app.addHook('preHandler', autenticar);

  app.post('/complejos', async (req, reply) => {
    const b = z
      .object({
        nombre: z.string().min(2).max(80),
        direccion: z.string().min(3),
        ciudad: z.string().min(2),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
        telefono: z.string().optional(),
        zona_horaria: z.string().default('America/Bogota'),
        anticipo_pct: z.number().int().min(0).max(100).default(30),
        cancelacion_gratis_horas: z.number().int().min(0).max(72).default(3),
      })
      .parse(req.body);
    const { rows } = await pool.query(
      `insert into complejos (dueno_id, nombre, direccion, ciudad, ubicacion, telefono, zona_horaria, anticipo_pct, cancelacion_gratis_horas)
       values ($1, $2, $3, $4, st_setsrid(st_makepoint($6, $5), 4326)::geography, $7, $8, $9, $10)
       returning id, nombre, aprobado`,
      [req.usuarioId, b.nombre, b.direccion, b.ciudad, b.lat, b.lng, b.telefono ?? null, b.zona_horaria, b.anticipo_pct, b.cancelacion_gratis_horas],
    );
    reply.code(201);
    return { ...rows[0], mensaje: 'Complejo creado. Saldrá en la app cuando lo aprobemos.' };
  });

  app.get('/dueno/complejos', async (req) => {
    const { rows } = await pool.query(
      `select co.id, co.nombre, co.direccion, co.ciudad, co.telefono, co.aprobado, co.activo,
              co.anticipo_pct, co.cancelacion_gratis_horas, co.comision_pct,
              (select count(*) from canchas ca where ca.complejo_id = co.id) as canchas
         from complejos co where co.dueno_id = $1 order by co.creado_en`,
      [req.usuarioId],
    );
    return { complejos: rows };
  });

  /** Ajustes que el dueño puede cambiar. La comisión y la aprobación no están aquí: son del admin. */
  app.patch('/dueno/complejos/:id', async (req) => {
    const { id } = uuid.parse(req.params);
    await duenoDeComplejo(req.usuarioId, id);
    const b = z
      .object({
        nombre: z.string().min(2).max(80),
        direccion: z.string().min(3),
        telefono: z.string().max(20).nullable(),
        anticipo_pct: z.number().int().min(0).max(100),
        cancelacion_gratis_horas: z.number().int().min(0).max(72),
      })
      .partial()
      .strip()
      .parse(req.body);
    await actualizar('complejos', id, b);
    const { rows } = await pool.query(
      `select id, nombre, direccion, ciudad, telefono, aprobado, anticipo_pct, cancelacion_gratis_horas, comision_pct
         from complejos where id = $1`,
      [id],
    );
    return rows[0];
  });

  /** Canchas del complejo con sus horarios de apertura. */
  app.get('/dueno/complejos/:id/canchas', async (req) => {
    const { id } = uuid.parse(req.params);
    await duenoDeComplejo(req.usuarioId, id);
    const { rows } = await pool.query(
      `select ca.id, ca.nombre, ca.tipo, ca.techada, ca.precio_hora, ca.duracion_min, ca.activa,
              coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'url', '/fotos/' || f.id) order by f.orden, f.creado_en)
                          from fotos_cancha f where f.cancha_id = ca.id), '[]') as fotos,
              coalesce((select jsonb_agg(jsonb_build_object('dia_semana', h.dia_semana, 'abre', to_char(h.abre, 'HH24:MI'),
                                                            'cierra', to_char(h.cierra, 'HH24:MI')) order by h.dia_semana)
                          from horarios_apertura h where h.cancha_id = ca.id), '[]') as horarios
         from canchas ca where ca.complejo_id = $1 order by ca.nombre`,
      [id],
    );
    return { canchas: rows };
  });

  /** Fotos de la cancha: el dueño sube hasta 6. La app y el panel las mandan reducidas, en base64. */
  app.post('/dueno/canchas/:id/fotos', { bodyLimit: 3_000_000 }, async (req, reply) => {
    const { id } = uuid.parse(req.params);
    const b = z.object({ imagen: z.string().min(100) }).parse(req.body);
    reply.code(201);
    return { fotos: await agregarFotoCancha(req.usuarioId, id, b.imagen) };
  });

  app.delete('/dueno/fotos/:id', async (req) => {
    const { id } = uuid.parse(req.params);
    return { fotos: await quitarFotoCancha(req.usuarioId, id) };
  });

  app.patch('/dueno/canchas/:id', async (req) => {
    const { id } = uuid.parse(req.params);
    await duenoDeCancha(pool, req.usuarioId, id);
    const b = z
      .object({
        nombre: z.string().min(1).max(40),
        tipo: z.enum(['F5', 'F6', 'F7', 'F8', 'F9', 'F11']),
        techada: z.boolean(),
        precio_hora: z.number().int().positive(),
        activa: z.boolean(),
      })
      .partial()
      .strip()
      .parse(req.body);
    await actualizar('canchas', id, b);
    const { rows } = await pool.query(
      `select id, nombre, tipo, techada, precio_hora, duracion_min, activa from canchas where id = $1`,
      [id],
    );
    return rows[0];
  });

  app.post('/complejos/:id/canchas', async (req, reply) => {
    const { id } = uuid.parse(req.params);
    await duenoDeComplejo(req.usuarioId, id);
    const b = z
      .object({
        nombre: z.string().min(1).max(40),
        tipo: z.enum(['F5', 'F6', 'F7', 'F8', 'F9', 'F11']),
        techada: z.boolean().default(false),
        precio_hora: z.number().int().positive(),
        duracion_min: z.number().int().min(30).max(180).multipleOf(30).default(60),
        horarios,
      })
      .parse(req.body);
    const cancha = await tx(async (c) => {
      const r = await c.query(
        `insert into canchas (complejo_id, nombre, tipo, techada, precio_hora, duracion_min)
         values ($1, $2, $3, $4, $5, $6) returning id, nombre, tipo, precio_hora, duracion_min`,
        [id, b.nombre, b.tipo, b.techada, b.precio_hora, b.duracion_min],
      );
      for (const h of b.horarios) {
        await c.query(`insert into horarios_apertura (cancha_id, dia_semana, abre, cierra) values ($1, $2, $3, $4)`, [
          r.rows[0].id, h.dia_semana, h.abre, h.cierra,
        ]);
      }
      return r.rows[0];
    });
    reply.code(201);
    return cancha;
  });

  app.put('/canchas/:id/horarios', async (req) => {
    const { id } = uuid.parse(req.params);
    await duenoDeCancha(pool, req.usuarioId, id);
    const b = z.object({ horarios }).parse(req.body);
    await tx(async (c) => {
      await c.query(`delete from horarios_apertura where cancha_id = $1`, [id]);
      for (const h of b.horarios) {
        await c.query(`insert into horarios_apertura (cancha_id, dia_semana, abre, cierra) values ($1, $2, $3, $4)`, [id, h.dia_semana, h.abre, h.cierra]);
      }
    });
    return { ok: true };
  });

  app.get('/dueno/complejos/:id/agenda', async (req) => {
    const { id } = uuid.parse(req.params);
    await duenoDeComplejo(req.usuarioId, id);
    const { rows } = await pool.query(AGENDA_SQL, [id, fechaQ.parse(req.query).fecha ?? null]);
    const canchas = new Map<string, { id: string; nombre: string; tipo: string; franjas: unknown[] }>();
    // Reputación de quien reservó por la app, para que el dueño sepa si suele llegar.
    const reputacion = new Map<string, unknown>();
    for (const jid of new Set(rows.filter((f) => f.origen === 'app' && f.jugador_id).map((f) => f.jugador_id as string))) {
      const s = await estadisticasDe(jid);
      reputacion.set(jid, { partidos: s.partidos, ausencias: s.ausencias, asistencia_pct: s.asistencia_pct, nivel_nombre: s.nivel_nombre, puntos: s.puntos });
    }
    for (const f of rows) {
      if (!canchas.has(f.cancha_id)) canchas.set(f.cancha_id, { id: f.cancha_id, nombre: f.cancha, tipo: f.tipo, franjas: [] });
      canchas.get(f.cancha_id)!.franjas.push({
        inicio: f.inicio, fin: f.fin, estado: f.estado, precio: f.precio, descuento_pct: f.descuento_pct, oferta_id: f.oferta_id,
        reserva: f.reserva_id ? { id: f.reserva_id, codigo: f.codigo, origen: f.origen, estado: f.reserva_estado, cliente: f.cliente, pagado: f.pagado, convocatoria: f.convocatoria, reputacion: reputacion.get(f.jugador_id) ?? null } : null,
      });
    }
    return { canchas: [...canchas.values()] };
  });

  /** Números del día: ocupación, ingresos y comisión de la plataforma. */
  app.get('/dueno/complejos/:id/resumen', async (req) => {
    const { id } = uuid.parse(req.params);
    await duenoDeComplejo(req.usuarioId, id);
    const { rows } = await pool.query(
      `with a as (${AGENDA_SQL})
       select count(*) as franjas,
              count(*) filter (where reserva_id is not null and origen <> 'bloqueo') as ocupadas,
              count(*) filter (where origen = 'app') as reservas_app,
              count(*) filter (where origen = 'manual') as reservas_manuales,
              coalesce(sum(precio_total) filter (where origen in ('app', 'manual') and estado = 'ocupada'), 0) as ingresos,
              coalesce(round(sum(precio_total * comision_pct / 100) filter (where origen = 'app' and estado = 'ocupada')), 0) as comision
         from a`,
      [id, fechaQ.parse(req.query).fecha ?? null],
    );
    const r = rows[0];
    if (!config.cobrosActivos) r.comision = 0;
    return { ...r, ocupacion_pct: r.franjas ? Math.round((r.ocupadas / r.franjas) * 100) : 0, neto: r.ingresos - r.comision };
  });

  app.post('/dueno/canchas/:id/reservas', async (req, reply) => {
    const { id } = uuid.parse(req.params);
    const b = z
      .object({
        inicio,
        nombre_contacto: z.string().min(1).max(60),
        telefono_contacto: z.string().max(20).optional(),
        tipo: z.enum(['manual', 'bloqueo']).default('manual'),
      })
      .parse(req.body);
    reply.code(201);
    return reservaManual(req.usuarioId, id, b);
  });

  app.post('/dueno/reservas/:id/cancelar', async (req) => {
    const { id } = uuid.parse(req.params);
    const b = z.object({ relampago_pct: z.number().int().min(5).max(90).optional() }).parse(req.body ?? {});
    const r = await cancelarPorDueno(req.usuarioId, id, b.relampago_pct);
    await cerrarPorReserva(id);
    return r;
  });

  /** El jugador no llegó: cuenta en sus estadísticas de asistencia. Solo para reservas de la app que ya empezaron. */
  app.post('/dueno/reservas/:id/no-llego', async (req) => {
    const { id } = uuid.parse(req.params);
    const { rows } = await pool.query(`select cancha_id, origen, estado, lower(horario) as inicio from reservas where id = $1`, [id]);
    const r = rows[0];
    if (!r) throw noEncontrado('La reserva');
    await duenoDeCancha(pool, req.usuarioId, r.cancha_id);
    if (r.origen !== 'app' || !['confirmada', 'completada', 'no_show'].includes(r.estado)) throw new AppError(409, 'estado_invalido', 'Solo se marca en reservas de la app.');
    if (new Date(r.inicio) > new Date()) throw new AppError(409, 'aun_no', 'Puedes marcarlo cuando empiece el partido.');
    const b = z.object({ no_llego: z.boolean().default(true) }).parse(req.body ?? {});
    await pool.query(`update reservas set estado = $2 where id = $1`, [id, b.no_llego ? 'no_show' : 'completada']);
    return { ok: true };
  });

  /** Partido abierto: el dueño convoca jugadores para llenar una hora libre. Cada uno paga su aporte en la cancha. */
  app.post('/dueno/canchas/:id/convocatoria', async (req, reply) => {
    const { id } = uuid.parse(req.params);
    const b = z
      .object({
        inicio,
        cupos: z.number().int().min(2).max(30),
        aporte: z.number().int().min(0).max(1_000_000),
        mensaje: z.string().max(200).optional(),
      })
      .parse(req.body);
    reply.code(201);
    return convocarComplejo(req.usuarioId, id, b);
  });

  /** Comisiones de partidos abiertos: lo que debe el dueño y a dónde pagar. */
  app.get('/dueno/cobros', async (req) => cobrosDeDueno(req.usuarioId));

  app.post('/dueno/canchas/:id/relampago', async (req, reply) => {
    const { id } = uuid.parse(req.params);
    const b = z.object({ inicio, descuento_pct: z.number().int().min(5).max(90) }).parse(req.body);
    reply.code(201);
    return lanzarRelampago(req.usuarioId, id, b.inicio, b.descuento_pct);
  });

  app.delete('/dueno/ofertas/:id', async (req) => {
    const { id } = uuid.parse(req.params);
    const { rows } = await pool.query(`select cancha_id from ofertas_relampago where id = $1`, [id]);
    if (!rows[0]) throw noEncontrado('La oferta');
    await duenoDeCancha(pool, req.usuarioId, rows[0].cancha_id);
    await pool.query(`update ofertas_relampago set activa = false where id = $1`, [id]);
    return { ok: true };
  });
}
