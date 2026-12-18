import pg from 'pg';
import { config } from './config.js';

// count(*) y bigint como número; numeric como número decimal.
pg.types.setTypeParser(20, (v) => parseInt(v, 10));
pg.types.setTypeParser(1700, (v) => parseFloat(v));

export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 20 });

export type Cliente = pg.PoolClient;

/** Ejecuta fn dentro de una transacción; hace rollback si algo falla. */
export async function tx<T>(fn: (c: Cliente) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
