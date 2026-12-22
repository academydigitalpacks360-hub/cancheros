import { z } from 'zod';
import { pool } from '../db.js';
import { AppError, noEncontrado } from '../errores.js';

export const POSICIONES = ['arquero', 'defensa', 'mediocampista', 'delantero'] as const;
export const numeroCamiseta = z.coerce.number().int().min(0).max(99);
export const posicion = z.enum(POSICIONES);

/** Tamaño máximo de la foto ya decodificada. La app la manda reducida (~100 KB). */
const MAX_FOTO = 1_500_000;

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

/** Revisa que sea de verdad una imagen JPEG o PNG mirando sus primeros bytes. */
function tipoDeImagen(b: Buffer): 'image/jpeg' | 'image/png' | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

export async function guardarFoto(usuarioId: string, base64: string) {
  const datos = Buffer.from(base64.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  if (datos.length > MAX_FOTO) throw new AppError(413, 'foto_muy_grande', 'La foto es muy pesada. Prueba con otra.');
  const tipo = tipoDeImagen(datos);
  if (!tipo) throw new AppError(400, 'foto_invalida', 'Ese archivo no es una foto JPG o PNG.');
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
