import { pool } from '../db.js';

/** Puntos: cada partido jugado suma y cada vez que no llega resta (nunca baja de 0). */
export const PUNTOS = { jugado: 10, ausencia: -20 } as const;

/** Nivel según los puntos. Cambia el borde del cromo; faltar baja de nivel. */
export const NIVELES = [
  { id: 'novato', nombre: 'Novato', desde: 0 },
  { id: 'titular', nombre: 'Titular', desde: 50 },
  { id: 'crack', nombre: 'Crack', desde: 200 },
  { id: 'leyenda', nombre: 'Leyenda', desde: 500 },
] as const;

/** Lunes (UTC) de la semana de una fecha, como número de semana desde 1970. */
const semana = (d: Date) => Math.floor((d.getTime() / 864e5 + 3) / 7);

/**
 * Estadísticas de un jugador con Cancheros:
 * - partidos: los que reservó por la app y ya se jugaron, más los de convocatorias con llegada verificada (código).
 * - asistencia_pct: partidos / (partidos + ausencias). Ausencias = "no llegó" marcado por el complejo o el capitán.
 * - fair_play: promedio de 1 a 5 que le dan los capitanes que lo aceptaron.
 * - puntos: +10 por partido jugado, −20 por cada vez que no llegó. Define el nivel.
 * - canchas: cuántas canchas distintas ha jugado. racha: semanas seguidas jugando (hasta esta semana o la anterior).
 */
export async function estadisticasDe(usuarioId: string) {
  const { rows } = await pool.query(
    `with jugados as (
       select r.cancha_id, upper(r.horario) as fin
         from reservas r where r.jugador_id = $1 and r.origen = 'app' and r.estado = 'completada'
       union all
       select r.cancha_id, upper(r.horario)
         from convocatoria_jugadores j join convocatorias cv on cv.id = j.convocatoria_id join reservas r on r.id = cv.reserva_id
        where j.jugador_id = $1 and j.estado = 'aceptado' and j.asistio
          and r.estado in ('confirmada', 'completada') and r.jugador_id is distinct from $1
     )
     select (select count(*) from jugados) as partidos,
            (select count(distinct cancha_id) from jugados) as canchas,
            (select coalesce(array_agg(fin), '{}') from jugados) as fechas,
            (select count(*) from reservas where jugador_id = $1 and estado = 'no_show')
              + (select count(*) from convocatoria_jugadores where jugador_id = $1 and estado = 'aceptado' and asistio = false) as ausencias,
            (select round(avg(calificacion)::numeric, 1) from convocatoria_jugadores where jugador_id = $1 and calificacion is not null) as fair_play,
            (select count(*) from convocatoria_jugadores where jugador_id = $1 and calificacion is not null) as calificaciones`,
    [usuarioId],
  );
  const x = rows[0];
  const partidos = x.partidos as number;
  const semanas = new Set((x.fechas as Date[]).map(semana));
  let racha = 0;
  let s = semana(new Date());
  if (!semanas.has(s)) s -= 1; // si esta semana aún no juega, la racha cuenta hasta la anterior
  while (semanas.has(s)) { racha++; s--; }
  const puntos = Math.max(0, partidos * PUNTOS.jugado + (x.ausencias as number) * PUNTOS.ausencia);
  const nivel = [...NIVELES].reverse().find((n) => puntos >= n.desde)!;
  const siguiente = NIVELES.find((n) => n.desde > puntos) ?? null;
  return {
    partidos,
    ausencias: x.ausencias as number,
    asistencia_pct: partidos + x.ausencias ? Math.round((partidos / (partidos + x.ausencias)) * 100) : null,
    fair_play: x.fair_play as number | null,
    calificaciones: x.calificaciones as number,
    canchas: x.canchas as number,
    racha_semanas: racha,
    nivel: nivel.id,
    nivel_nombre: nivel.nombre,
    puntos,
    /** faltan = puntos que le faltan para el siguiente nivel. */
    siguiente_nivel: siguiente ? { nombre: siguiente.nombre, faltan: siguiente.desde - puntos } : null,
  };
}
