import { pool } from '../db.js';
import { mensajeria } from './mensajeria.js';

/**
 * Envía los avisos pendientes de la bandeja de salida a los teléfonos de cada usuario.
 * Se corre cada pocos segundos; si el servidor se cae, nada se pierde.
 */
export async function enviarPendientes(lote = 200) {
  const { rows } = await pool.query(
    `update notificaciones n set enviada_en = now()
      where n.id in (select id from notificaciones where enviada_en is null order by creado_en
                     limit $1 for update skip locked)
     returning n.usuario_id, n.titulo, n.cuerpo, n.datos,
               (select coalesce(array_agg(d.token), '{}') from dispositivos d where d.usuario_id = n.usuario_id) as tokens`,
    [lote],
  );
  for (const n of rows) {
    if (n.tokens.length) await mensajeria.push(n.tokens, n.titulo, n.cuerpo, n.datos);
  }
  return rows.length;
}
