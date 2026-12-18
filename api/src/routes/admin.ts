import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../db.js';
import { AppError, noEncontrado } from '../errores.js';
import { exigirAdmin } from '../services/auth.js';
import { proveedor } from '../services/proveedorPagos.js';
import { confirmarPago } from '../services/reservas.js';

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
  });

  /** Aviso de la pasarela cuando un pago se aprueba (p. ej. PSE). Va firmado con HMAC. */
  app.post('/webhooks/pagos', async (req) => {
    const cuerpo = JSON.stringify(req.body);
    if (!proveedor.firmaValida(cuerpo, req.headers['x-firma'] as string | undefined)) {
      throw new AppError(401, 'firma_invalida', 'Firma inválida.');
    }
    const b = z.object({ ref: z.string(), estado: z.enum(['aprobado', 'rechazado']) }).parse(req.body);
    if (b.estado === 'aprobado') await confirmarPago(b.ref);
    else await pool.query(`update pagos set estado = 'rechazado', actualizado_en = now() where proveedor_ref = $1 and estado = 'pendiente'`, [b.ref]);
    return { ok: true };
  });
}
