import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../db.js';
import { AppError, noEncontrado } from '../errores.js';
import { autenticar } from '../services/auth.js';
import { metodosEnApp } from '../services/pasarelas/index.js';
import { guardarFoto, numeroCamiseta, posicion, quitarFoto, verPerfil } from '../services/perfil.js';
import { calificar, cerrar, recibirLlegada, cerrarPorReserva, convocarEquipo, convocatoriasCerca, decidir, misConvocatorias, retirarme, unirme, verConvocatoria } from '../services/convocatorias.js';
import { estadisticasDe } from '../services/estadisticas.js';
import { COLUMNAS_RESERVA, apartar, cancelarPorJugador, pagar, soltar, verReserva } from '../services/reservas.js';

const uuid = z.object({ id: z.string().uuid() });

export async function rutasJugador(app: FastifyInstance) {
  app.addHook('preHandler', autenticar);

  app.get('/me', async (req) => ({ ...(await verPerfil(req.usuarioId)), estadisticas: await estadisticasDe(req.usuarioId) }));

  /** Datos del cromo del jugador. Null borra el número o la posición. */
  app.patch('/me', async (req) => {
    const b = z
      .object({
        nombre: z.string().trim().min(1).max(60).optional(),
        numero_camiseta: numeroCamiseta.nullable().optional(),
        posicion: posicion.nullable().optional(),
      })
      .strict()
      .parse(req.body);
    const campos = Object.entries(b).filter(([, v]) => v !== undefined);
    if (campos.length) {
      await pool.query(
        `update usuarios set ${campos.map(([k], i) => `${k} = $${i + 2}`).join(', ')} where id = $1`,
        [req.usuarioId, ...campos.map(([, v]) => v)],
      );
    }
    return verPerfil(req.usuarioId);
  });

  /** Foto del cromo, en base64 (la app la manda ya recortada y reducida). */
  app.put('/me/foto', { bodyLimit: 3_000_000 }, async (req) => {
    const b = z.object({ imagen: z.string().min(100) }).parse(req.body);
    return guardarFoto(req.usuarioId, b.imagen);
  });

  app.delete('/me/foto', async (req) => quitarFoto(req.usuarioId));

  app.put('/me/ubicacion', async (req) => {
    const b = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).parse(req.body);
    await pool.query(`update usuarios set ubicacion = st_setsrid(st_makepoint($2, $1), 4326)::geography where id = $3`, [b.lat, b.lng, req.usuarioId]);
    return { ok: true };
  });

  app.post('/me/dispositivos', async (req) => {
    const b = z.object({ token: z.string().min(10), plataforma: z.enum(['ios', 'android', 'web']) }).parse(req.body);
    await pool.query(
      `insert into dispositivos (usuario_id, token, plataforma) values ($1, $2, $3)
       on conflict (token) do update set usuario_id = excluded.usuario_id, actualizado_en = now()`,
      [req.usuarioId, b.token, b.plataforma],
    );
    return { ok: true };
  });

  app.get('/me/reservas', async (req) => {
    const { rows } = await pool.query(
      `select ${COLUMNAS_RESERVA}, ca.nombre as cancha, co.nombre as complejo,
              (select cv.id from convocatorias cv where cv.reserva_id = r.id and cv.estado <> 'cerrada') as convocatoria_id
         from reservas r join canchas ca on ca.id = r.cancha_id join complejos co on co.id = ca.complejo_id
        where r.jugador_id = $1 and r.estado not in ('expirada')
        order by lower(r.horario) desc limit 100`,
      [req.usuarioId],
    );
    return { reservas: rows };
  });

  app.get('/reservas/:id', async (req) => {
    const r = await verReserva(uuid.parse(req.params).id);
    if (!r || r.jugador_id !== req.usuarioId) throw noEncontrado('La reserva');
    return r;
  });

  /** Paso 1: apartar la franja (queda bloqueada unos minutos). */
  app.post('/reservas', async (req, reply) => {
    const b = z.object({ cancha_id: z.string().uuid(), inicio: z.string().datetime({ offset: true }) }).parse(req.body);
    reply.code(201);
    return apartar(req.usuarioId, b.cancha_id, b.inicio);
  });

  /** Paso 2: pagar el anticipo o el total. */
  app.post('/reservas/:id/pagar', async (req) => {
    const { id } = uuid.parse(req.params);
    const metodos = metodosEnApp();
    const b = z
      .object({ modo: z.enum(['anticipo', 'total']), metodo: z.string().optional() })
      .refine((x) => (metodos.length ? metodos.includes(x.metodo ?? '') : true), { message: 'Método de pago inválido', path: ['metodo'] })
      .parse(req.body);
    if (!metodos.length) b.metodo = undefined;
    return pagar(req.usuarioId, id, b.modo, b.metodo);
  });

  app.post('/reservas/:id/soltar', async (req) => soltar(req.usuarioId, uuid.parse(req.params).id));

  app.post('/reservas/:id/cancelar', async (req) => {
    const { id } = uuid.parse(req.params);
    const r = await cancelarPorJugador(req.usuarioId, id);
    await cerrarPorReserva(id);
    return r;
  });

  // ---------------------------------------------------------------- convocatorias

  /** "Me faltan jugadores": el capitán convoca desde su reserva. El aporte se paga por fuera (efectivo o Nequi). */
  app.post('/reservas/:id/convocatoria', async (req, reply) => {
    const { id } = uuid.parse(req.params);
    const b = z
      .object({
        faltan: z.number().int().min(1).max(21),
        posicion: posicion.nullable().optional(),
        aporte: z.number().int().min(0).max(1_000_000),
        mensaje: z.string().max(200).optional(),
      })
      .parse(req.body);
    reply.code(201);
    return convocarEquipo(req.usuarioId, id, b);
  });

  app.get('/convocatorias', async (req) => {
    const q = z
      .object({
        lat: z.coerce.number().min(-90).max(90),
        lng: z.coerce.number().min(-180).max(180),
        radio_km: z.coerce.number().positive().max(50).default(15),
      })
      .parse(req.query);
    return { convocatorias: await convocatoriasCerca(req.usuarioId, q.lat, q.lng, q.radio_km) };
  });

  app.get('/me/convocatorias', async (req) => ({ convocatorias: await misConvocatorias(req.usuarioId) }));

  app.get('/convocatorias/:id', async (req) => verConvocatoria(req.usuarioId, uuid.parse(req.params).id));

  app.post('/convocatorias/:id/unirme', async (req) => unirme(req.usuarioId, uuid.parse(req.params).id));

  app.post('/convocatorias/:id/retirarme', async (req) => retirarme(req.usuarioId, uuid.parse(req.params).id));

  app.post('/convocatorias/:id/cerrar', async (req) => cerrar(req.usuarioId, uuid.parse(req.params).id));

  const jugadorEn = z.object({ id: z.string().uuid(), jugador: z.string().uuid() });

  app.post('/convocatorias/:id/jugadores/:jugador', async (req) => {
    const p = jugadorEn.parse(req.params);
    const b = z.object({ accion: z.enum(['aceptar', 'rechazar']) }).parse(req.body);
    return decidir(req.usuarioId, p.id, p.jugador, b.accion === 'aceptar');
  });

  app.post('/convocatorias/:id/jugadores/:jugador/calificar', async (req) => {
    const p = jugadorEn.parse(req.params);
    const b = z.object({ asistio: z.boolean().nullable().optional(), estrellas: z.number().int().min(1).max(5).optional() }).parse(req.body);
    return calificar(req.usuarioId, p.id, p.jugador, b);
  });

  /** Quien convocó escribe el código de llegada del jugador al recibirlo. */
  app.post('/convocatorias/:id/llegada', async (req) => {
    const { id } = uuid.parse(req.params);
    const { codigo } = z.object({ codigo: z.string().trim().regex(/^\d{4}$/, 'El código tiene 4 números.') }).parse(req.body);
    return recibirLlegada(req.usuarioId, id, codigo);
  });

  app.post('/reservas/:id/resena', async (req, reply) => {
    const { id } = uuid.parse(req.params);
    const b = z.object({ estrellas: z.number().int().min(1).max(5), comentario: z.string().max(500).optional() }).parse(req.body);
    const { rows } = await pool.query(
      `select r.estado, ca.complejo_id from reservas r join canchas ca on ca.id = r.cancha_id
        where r.id = $1 and r.jugador_id = $2`,
      [id, req.usuarioId],
    );
    if (!rows[0]) throw noEncontrado('La reserva');
    if (rows[0].estado !== 'completada') throw new AppError(409, 'aun_no', 'Puedes calificar cuando termine el partido.');
    await pool.query(
      `insert into resenas (reserva_id, complejo_id, jugador_id, estrellas, comentario) values ($1, $2, $3, $4, $5)
       on conflict (reserva_id) do update set estrellas = excluded.estrellas, comentario = excluded.comentario`,
      [id, rows[0].complejo_id, req.usuarioId, b.estrellas, b.comentario ?? null],
    );
    reply.code(201);
    return { ok: true };
  });
}
