import { z } from 'zod';
import { pool } from '../db.js';
import { noEncontrado } from '../errores.js';
import { leerImagen } from './imagenes.js';

export const POSICIONES = ['arquero', 'defensa', 'mediocampista', 'delantero'] as const;
export const numeroCamiseta = z.coerce.number().int().min(0).max(99);
export const posicion = z.enum(POSICIONES);


/** Lo que ve el jugador de sí mismo. `foto_url` es relativa a la API y cambia con cada foto nueva. */
export async function verPerfil(usuarioId: string) {
  const { rows } = await pool.query(
    `select id, nombre, telefono, email, es_admin, numero_camiseta, posicion,
            case when foto_version > 0 then '/usuarios/' || id || '/foto?v=' || foto_version end as foto_url
       from usuarios where id = $1`,
    [usuarioId],
  );
  if (!rows[0]) throw noEncontrado('El usuario');
  return rows[0];
}

export async function guardarFoto(usuarioId: string, base64: string) {
  const { datos, tipo } = leerImagen(base64);
  await pool.query(
    `insert into fotos_perfil (usuario_id, tipo, imagen) values ($1, $2, $3)
     on conflict (usuario_id) do update set tipo = excluded.tipo, imagen = excluded.imagen, actualizado_en = now()`,
    [usuarioId, tipo, datos],
  );
  await pool.query(`update usuarios set foto_version = foto_version + 1 where id = $1`, [usuarioId]);
  return verPerfil(usuarioId);
}

export async function quitarFoto(usuarioId: string) {
  await pool.query(`delete from fotos_perfil where usuario_id = $1`, [usuarioId]);
  await pool.query(`update usuarios set foto_version = 0 where id = $1`, [usuarioId]);
  return verPerfil(usuarioId);
}
