import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pool } from '../db.js';

const DIR = join(import.meta.dirname, '../../../db/migrations');

/** Aplica, en orden, los archivos .sql de db/migrations que aún no se han aplicado. */
export async function migrar(silencioso = false) {
  await pool.query(`create table if not exists schema_migraciones (nombre text primary key, aplicada_en timestamptz not null default now())`);
  const hechas = new Set((await pool.query(`select nombre from schema_migraciones`)).rows.map((r) => r.nombre));
  for (const f of (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort()) {
    if (hechas.has(f)) continue;
    const sql = await readFile(join(DIR, f), 'utf8');
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(sql);
      await c.query(`insert into schema_migraciones (nombre) values ($1)`, [f]);
      await c.query('commit');
      if (!silencioso) console.log(`Aplicada ${f}`);
    } catch (e) {
      await c.query('rollback');
      throw e;
    } finally {
      c.release();
    }
  }
}

if (/migrate\.[tj]s$/.test(process.argv[1] ?? '')) {
  migrar().then(() => pool.end(), (e) => { console.error(e); process.exit(1); });
}
