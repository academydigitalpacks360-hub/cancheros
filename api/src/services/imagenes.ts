import { pool } from '../db.js';
import { AppError, noEncontrado, prohibido } from '../errores.js';
import { duenoDeCancha } from './reservas.js';

/** Tamaño máximo de una foto ya decodificada. La app y el panel la mandan reducida (~150 KB). */
const MAX_FOTO = 1_500_000;
/** Fotos por cancha. */
export const MAX_FOTOS_CANCHA = 6;

/** Revisa que sea de verdad una imagen JPEG o PNG mirando sus primeros bytes. */
function tipoDeImagen(b: Buffer): 'image/jpeg' | 'image/png' | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

/** Decodifica una foto en base64 (con o sin "data:...") y la valida. */
export function leerImagen(base64: string) {
  const datos = Buffer.from(base64.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  if (datos.length > MAX_FOTO) throw new AppError(413, 'foto_muy_grande', 'La foto es muy pesada. Prueba con otra.');
  const tipo = tipoDeImagen(datos);
  if (!tipo) throw new AppError(400, 'foto_invalida', 'Ese archivo no es una foto JPG o PNG.');
  return { datos, tipo };
}

/** SQL que da las URLs de las fotos de la cancha `ca`, en orden. */
export const FOTOS_SQL = `coalesce((select array_agg('/fotos/' || f.id order by f.orden, f.creado_en) from fotos_cancha f where f.cancha_id = ca.id), '{}')`;

export async function fotosDeCancha(canchaId: string) {
  const { rows } = await pool.query(
    `select id, '/fotos/' || id as url from fotos_cancha where cancha_id = $1 order by orden, creado_en`,
    [canchaId],
  );
  return rows as { id: string; url: string }[];
}

export async function agregarFotoCancha(usuarioId: string, canchaId: string, base64: string) {
  await duenoDeCancha(pool, usuarioId, canchaId);
  const { datos, tipo } = leerImagen(base64);
  const { rowCount } = await pool.query(
    `insert into fotos_cancha (cancha_id, orden, tipo, imagen)
     select $1, coalesce(max(orden), 0) + 1, $2, $3 from fotos_cancha where cancha_id = $1
     having count(*) < $4`,
    [canchaId, tipo, datos, MAX_FOTOS_CANCHA],
  );
  if (!rowCount) throw new AppError(409, 'muchas_fotos', `Cada cancha puede tener hasta ${MAX_FOTOS_CANCHA} fotos. Borra una para subir otra.`);
  return fotosDeCancha(canchaId);
}

export async function quitarFotoCancha(usuarioId: string, fotoId: string) {
  const { rows } = await pool.query(
    `select f.cancha_id, co.dueno_id from fotos_cancha f join canchas ca on ca.id = f.cancha_id
       join complejos co on co.id = ca.complejo_id where f.id = $1`,
    [fotoId],
  );
  if (!rows[0]) throw noEncontrado('La foto');
  if (rows[0].dueno_id !== usuarioId) throw prohibido();
  await pool.query(`delete from fotos_cancha where id = $1`, [fotoId]);
  return fotosDeCancha(rows[0].cancha_id);
}
