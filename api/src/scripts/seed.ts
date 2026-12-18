import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pool } from '../db.js';

/** Carga datos de ejemplo (db/seed.sql): un dueño, un admin, 3 complejos y 6 canchas. */
const sql = await readFile(join(import.meta.dirname, '../../../db/seed.sql'), 'utf8');
await pool.query(sql);
console.log('Datos de ejemplo cargados.');
await pool.end();
