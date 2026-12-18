import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.js';
import { pool } from '../db.js';
import { migrar } from './migrate.js';

/**
 * Se corre antes de arrancar el servidor publicado: aplica las migraciones pendientes y,
 * en modo pruebas, carga los datos de ejemplo si la base de datos está vacía.
 */
await migrar();
if (config.modoPruebas) {
  const { rows } = await pool.query(`select count(*)::int as n from usuarios`);
  if (rows[0].n === 0) {
    await pool.query(await readFile(join(import.meta.dirname, '../../../db/seed.sql'), 'utf8'));
    console.log('Datos de ejemplo cargados (modo pruebas).');
  }
}
await pool.end();
