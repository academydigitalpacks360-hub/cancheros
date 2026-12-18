import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../db.js';
import { AppError, noEncontrado } from '../errores.js';
import { exigirAdmin } from '../services/auth.js';
import { FirmaInvalida, pasarela } from '../services/pasarelas/index.js';
import { aplicarResultado, finalizarReembolso } from '../services/reservas.js';

export async function rutasAdmin(app: FastifyInstance) {
  app.register(async (a) => {
    a.addHook('preHandler', exigirAdmin);

    a.get('/admin/complejos', async () => {
      const { rows } = await pool.query(
        `select co.id, co.nombre, co.ciudad, co.direccion, co.aprobado, u.nombre as dueno, u.telefono
           from complejos co join usuarios u on u.id = co.dueno_id
          order by co.aprobado, co.creado_en desc limit 200`,
      );
      return { complejos: rows };
    });

    a.post('/admin/complejos/:id/aprobar', async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      const r = await pool.query(`update complejos set aprobado = true where id = $1 returning id, nombre, aprobado`, [id]);
      if (!r.rows[0]) throw noEncontrado('El complejo');
      return r.rows[0];
    });

    /** Devoluciones que la pasarela no hizo sola y hay que hacer desde su panel. */
    a.get('/admin/reembolsos', async () => {
      const { rows } = await pool.query(
        `select p.id, p.monto, p.metodo, p.proveedor, p.proveedor_ref, p.nota, p.actualizado_en,
                r.codigo as reserva, u.nombre as jugador, u.telefono
           from pagos p join reservas r on r.id = p.reserva_id left join usuarios u on u.id = p.usuario_id
          where p.estado = 'reembolso_pendiente' order by p.actualizado_en`,
      );
      return { reembolsos: rows };
    });

    a.post('/admin/reembolsos/:id/hecho', async (req) => {
      const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
      const { ref } = z.object({ ref: z.string().trim().min(1).max(120) }).parse(req.body);
      const p = await finalizarReembolso(id, ref);
      if (!p) throw new AppError(409, 'estado_invalido', 'Ese pago no tiene una devolución pendiente.');
      return { id: p.id, estado: 'reembolsado' };
    });
  });

  /**
   * Avisos de la pasarela cuando cambia un pago. Cada pasarela tiene su URL y su forma de
   * firmar; solo se acepta la de la pasarela activa.
   */
  app.post('/webhooks/pagos/:pasarela', async (req, reply) => {
    const { pasarela: nombre } = req.params as { pasarela: string };
    const pas = pasarela();
    if (nombre !== pas.nombre) throw new AppError(404, 'pasarela_inactiva', 'Esa pasarela no está activa.');
    let res;
    try {
      res = await pas.procesarWebhook({ headers: req.headers, query: req.query as Record<string, unknown>, body: req.body });
    } catch (e) {
      if (e instanceof FirmaInvalida) throw new AppError(401, 'firma_invalida', 'Firma inválida.');
      throw e; // error al consultar la pasarela: respondemos 500 y ella reintenta
    }
    if (res) await aplicarResultado(res);
    return reply.send({ ok: true });
  });
}
