import { config } from '../config.js';
import { pool, tx, type Cliente } from '../db.js';
import { AppError, noEncontrado, prohibido } from '../errores.js';
import { estadisticasDe } from './estadisticas.js';
import { cancelarPorDueno, duenoDeCancha, reservaManual } from './reservas.js';

/**
 * Convocatorias de jugadores.
 * - equipo: el capitán (quien reservó) avisa que le faltan jugadores; él acepta a quien se postula.
 * - complejo: el dueño abre un "partido abierto" en una hora libre; los jugadores entran directo.
 * El aporte de cada jugador se paga por fuera de la app (efectivo o Nequi).
 *
 * Llegada: cada jugador aceptado tiene un código de 4 números. Quien convocó lo escribe al
 * recibirlo (y cobrarle); así queda verificado que jugó. En los partidos abiertos, Cancheros
 * cobra al dueño una comisión sobre lo que pagaron los jugadores verificados.
 */

/** Desde cuándo y hasta cuándo se pueden recibir códigos de llegada. */
export const LLEGADA_DESDE_MIN = 60;
export const LLEGADA_HASTA_H = 3;

type Tipo = 'equipo' | 'complejo';

/** Cuántos jugadores caben en total según el tipo de cancha (los dos equipos). */
export const JUGADORES_POR_TIPO: Record<string, number> = { F5: 10, F6: 12, F7: 14, F8: 16, F9: 18, F11: 22 };

const fechaCorta = (col: string) => `
  case (${col} at time zone co.zona_horaria)::date - (now() at time zone co.zona_horaria)::date
    when 0 then 'hoy' when 1 then 'mañana'
    else to_char(${col} at time zone co.zona_horaria, 'DD/MM') end
  || ' a las ' || to_char(${col} at time zone co.zona_horaria, 'HH24:MI')`;

/** Deja un aviso en la bandeja de salida (se envía por push en segundo plano). */
async function avisar(c: Cliente | typeof pool, usuarioId: string, tipo: string, titulo: string, cuerpo: string, convocatoriaId: string) {
  await c.query(
    `insert into notificaciones (usuario_id, tipo, titulo, cuerpo, datos) values ($1, $2, $3, $4, $5)`,
    [usuarioId, tipo, titulo, cuerpo, { url: `/partido/${convocatoriaId}`, convocatoria_id: convocatoriaId }],
  );
}

/** Avisa a los jugadores cercanos (y de la posición pedida, si hay una). */
async function avisarCercanos(c: Cliente, convocatoriaId: string) {
  const r = await c.query(
    `insert into notificaciones (usuario_id, tipo, titulo, cuerpo, datos)
     select u.id, 'convocatoria',
            case when cv.tipo = 'equipo'
                 then '⚽ Faltan ' || cv.cupos || case when cv.cupos = 1 then ' jugador' else ' jugadores' end || ' cerca de ti'
                 else '🏟️ Partido abierto cerca de ti' end,
            co.nombre || ' · ' || ${fechaCorta('lower(r.horario)')} || ' · ' || ca.tipo ||
              case when cv.aporte > 0 then ' · $' || replace(to_char(cv.aporte, 'FM999G999G999'), ',', '.') || ' c/u' else '' end ||
              case when cv.posicion is not null then ' · buscan ' || cv.posicion else '' end,
            jsonb_build_object('url', '/partido/' || cv.id, 'convocatoria_id', cv.id)
       from convocatorias cv
       join reservas r on r.id = cv.reserva_id
       join canchas ca on ca.id = r.cancha_id
       join complejos co on co.id = ca.complejo_id
       join usuarios u on u.ubicacion is not null
                      and st_dwithin(u.ubicacion, co.ubicacion, $2 * 1000)
                      and u.id <> cv.creador_id and u.id <> co.dueno_id
                      and (cv.posicion is null or u.posicion is null or u.posicion = cv.posicion)
                      and u.id is distinct from r.jugador_id
      where cv.id = $1`,
    [convocatoriaId, config.radioConvocatoriaKm],
  );
  return r.rowCount ?? 0;
}

/** El capitán avisa que le faltan jugadores para su reserva. */
export async function convocarEquipo(usuarioId: string, reservaId: string, d: { faltan: number; posicion?: string | null; aporte: number; mensaje?: string }) {
  return tx(async (c) => {
    const { rows } = await c.query(
      `select r.jugador_id, r.estado, lower(r.horario) as inicio from reservas r where r.id = $1 for update`,
      [reservaId],
    );
    const r = rows[0];
    if (!r || r.jugador_id !== usuarioId) throw noEncontrado('La reserva');
    if (r.estado !== 'confirmada') throw new AppError(409, 'estado_invalido', 'Solo puedes convocar jugadores para una reserva confirmada.');
    if (new Date(r.inicio) <= new Date()) throw new AppError(409, 'ya_empezo', 'El partido ya empezó.');
    const id = await insertar(c, 'equipo', reservaId, usuarioId, d.faltan, d.posicion ?? null, d.aporte, d.mensaje);
    const notificados = await avisarCercanos(c, id);
    return { id, notificados };
  });
}

/** El dueño abre un partido abierto en una hora libre para llenar la cancha. */
export async function convocarComplejo(usuarioId: string, canchaId: string, d: { inicio: string; cupos: number; aporte: number; mensaje?: string }) {
  await duenoDeCancha(pool, usuarioId, canchaId);
  const deuda = config.cobrosActivos ? await deudaDeDueno(usuarioId) : { cobros: 0, total: 0 };
  if (deuda.cobros > 0) {
    throw new AppError(409, 'pago_pendiente',
      `Tienes un pago pendiente de $${deuda.total.toLocaleString('es-CO')} por ${deuda.cobros === 1 ? 'un partido abierto' : `${deuda.cobros} partidos abiertos`}. Cuando confirmemos tu pago, puedes abrir otro.`);
  }
  const reserva = await reservaManual(usuarioId, canchaId, { inicio: d.inicio, nombre_contacto: 'Partido abierto (Cancheros)', tipo: 'manual' });
  try {
    return await tx(async (c) => {
      const id = await insertar(c, 'complejo', reserva.id, usuarioId, d.cupos, null, d.aporte, d.mensaje);
      const notificados = await avisarCercanos(c, id);
      return { id, notificados, reserva_id: reserva.id as string };
    });
  } catch (e) {
    // Si no se pudo crear la convocatoria, se libera la hora.
    await cancelarPorDueno(usuarioId, reserva.id).catch(() => {});
    throw e;
  }
}

async function insertar(c: Cliente, tipo: Tipo, reservaId: string, creador: string, cupos: number, posicion: string | null, aporte: number, mensaje?: string) {
  try {
    const { rows } = await c.query(
      `insert into convocatorias (tipo, reserva_id, creador_id, cupos, posicion, aporte, mensaje)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [tipo, reservaId, creador, cupos, posicion, aporte, mensaje?.trim() || null],
    );
    return rows[0].id as string;
  } catch (e) {
    if ((e as { code?: string }).code === '23505') throw new AppError(409, 'ya_convocada', 'Ya hay una convocatoria abierta para este partido.');
    throw e;
  }
}

/** Datos de la convocatoria con su partido. `aceptados` y `pendientes` son conteos. */
const COLUMNAS = `
  cv.id, cv.tipo, cv.cupos, cv.posicion, cv.aporte, cv.mensaje, cv.estado, cv.creador_id, cv.reserva_id,
  lower(r.horario) as inicio, upper(r.horario) as fin, r.estado as reserva_estado,
  ca.id as cancha_id, ca.nombre as cancha, ca.tipo as tipo_cancha,
  co.nombre as complejo, co.direccion, co.ciudad,
  st_y(co.ubicacion::geometry) as lat, st_x(co.ubicacion::geometry) as lng,
  (select count(*) from convocatoria_jugadores j where j.convocatoria_id = cv.id and j.estado = 'aceptado') as aceptados,
  (select count(*) from convocatoria_jugadores j where j.convocatoria_id = cv.id and j.estado = 'pendiente') as pendientes,
  jsonb_build_object('id', u.id, 'nombre', u.nombre, 'numero_camiseta', u.numero_camiseta, 'posicion', u.posicion,
                     'foto_url', case when u.foto_version > 0 then '/usuarios/' || u.id || '/foto?v=' || u.foto_version end) as creador`;

const DESDE = `
  from convocatorias cv
  join reservas r on r.id = cv.reserva_id
  join canchas ca on ca.id = r.cancha_id
  join complejos co on co.id = ca.complejo_id
  join usuarios u on u.id = cv.creador_id`;

/** Convocatorias abiertas cerca, de las que aún no empiezan. */
export async function convocatoriasCerca(usuarioId: string, lat: number, lng: number, radioKm: number) {
  const { rows } = await pool.query(
    `select ${COLUMNAS},
            round((st_distance(co.ubicacion, st_setsrid(st_makepoint($3, $2), 4326)::geography) / 1000)::numeric, 1) as km,
            (select j.estado from convocatoria_jugadores j where j.convocatoria_id = cv.id and j.jugador_id = $1) as mi_estado
       ${DESDE}
      where cv.estado = 'abierta' and r.estado = 'confirmada' and lower(r.horario) > now()
        and cv.creador_id <> $1 and r.jugador_id is distinct from $1
        and st_dwithin(co.ubicacion, st_setsrid(st_makepoint($3, $2), 4326)::geography, $4 * 1000)
      order by lower(r.horario), km
      limit 50`,
    [usuarioId, lat, lng, radioKm],
  );
  return rows;
}

/** Las que abrí y a las que me apunté, de partidos que no han terminado hace más de un día. */
export async function misConvocatorias(usuarioId: string) {
  const { rows } = await pool.query(
    `select ${COLUMNAS},
            case when cv.creador_id = $1 then 'creador' else j.estado end as mi_estado
       ${DESDE}
       left join convocatoria_jugadores j on j.convocatoria_id = cv.id and j.jugador_id = $1
      where (cv.creador_id = $1 or (j.jugador_id is not null and j.estado <> 'retirado'))
        and upper(r.horario) > now() - interval '2 days'
        and (cv.estado <> 'cerrada' or j.estado = 'aceptado')
      order by lower(r.horario)`,
    [usuarioId],
  );
  return rows;
}

/** Detalle. Quien convocó ve a los postulantes con su cromo y estadísticas; los aceptados ven cómo contactar. */
export async function verConvocatoria(usuarioId: string, id: string) {
  const { rows } = await pool.query(
    `select ${COLUMNAS}, u.telefono as creador_telefono, co.telefono as complejo_telefono, co.dueno_id,
            yo.estado as mi_estado, case when yo.estado = 'aceptado' then yo.codigo end as mi_codigo,
            yo.asistio as mi_asistencia
       ${DESDE}
       left join convocatoria_jugadores yo on yo.convocatoria_id = cv.id and yo.jugador_id = $2
      where cv.id = $1`,
    [id, usuarioId],
  );
  const cv = rows[0];
  if (!cv) throw noEncontrado('La convocatoria');
  const ahora = Date.now();
  cv.recibir_llegadas = ahora >= new Date(cv.inicio).getTime() - LLEGADA_DESDE_MIN * 60_000
    && ahora <= new Date(cv.fin).getTime() + LLEGADA_HASTA_H * 3_600_000;
  const soyCreador = cv.creador_id === usuarioId;
  const dentro = soyCreador || cv.mi_estado === 'aceptado';

  // Contacto: solo entre quienes ya están en el partido.
  const contacto = cv.tipo === 'complejo' ? cv.complejo_telefono : cv.creador_telefono;
  const base = { ...cv, soy_creador: soyCreador, contacto: dentro && !soyCreador ? contacto : null };
  delete base.creador_telefono;
  delete base.complejo_telefono;
  delete base.dueno_id;

  const jugadores = await pool.query(
    `select j.estado, j.asistio, j.calificacion, j.llego_en, u.id, u.nombre, u.numero_camiseta, u.posicion,
            case when u.foto_version > 0 then '/usuarios/' || u.id || '/foto?v=' || u.foto_version end as foto_url,
            case when $2 and j.estado = 'aceptado' then u.telefono end as telefono
       from convocatoria_jugadores j join usuarios u on u.id = j.jugador_id
      where j.convocatoria_id = $1 and j.estado in ('pendiente', 'aceptado') and ($2 or j.estado = 'aceptado')
      order by j.estado, j.creado_en`,
    [id, soyCreador],
  );
  const lista = await Promise.all(
    jugadores.rows.map(async (j) => ({ ...j, estadisticas: await estadisticasDe(j.id) })),
  );
  return { ...base, jugadores: lista };
}

async function bloquear(c: Cliente, id: string) {
  const { rows } = await c.query(
    `select cv.*, lower(r.horario) as inicio, upper(r.horario) as fin, r.estado as reserva_estado, r.jugador_id as reservo,
            co.nombre as complejo, co.zona_horaria
       from convocatorias cv join reservas r on r.id = cv.reserva_id
       join canchas ca on ca.id = r.cancha_id join complejos co on co.id = ca.complejo_id
      where cv.id = $1 for update of cv`,
    [id],
  );
  if (!rows[0]) throw noEncontrado('La convocatoria');
  return rows[0];
}

/** Un código de 4 números que no tenga otro jugador del mismo partido (la convocatoria ya está bloqueada). */
async function nuevoCodigo(c: Cliente, id: string) {
  const usados = new Set((await c.query(`select codigo from convocatoria_jugadores where convocatoria_id = $1 and codigo is not null`, [id])).rows.map((r) => r.codigo));
  for (;;) {
    const codigo = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    if (!usados.has(codigo)) return codigo;
  }
}

const contarAceptados = async (c: Cliente, id: string) =>
  (await c.query(`select count(*) as n from convocatoria_jugadores where convocatoria_id = $1 and estado = 'aceptado'`, [id])).rows[0].n as number;

async function nombreDe(c: Cliente, usuarioId: string) {
  return ((await c.query(`select nombre from usuarios where id = $1`, [usuarioId])).rows[0]?.nombre as string) || 'Un jugador';
}

/** Un jugador se apunta. En partidos abiertos del complejo entra directo; en los de equipo espera al capitán. */
export async function unirme(usuarioId: string, id: string) {
  return tx(async (c) => {
    const cv = await bloquear(c, id);
    if (cv.creador_id === usuarioId || cv.reservo === usuarioId) throw new AppError(409, 'es_tuyo', 'Este partido es tuyo.');
    if (cv.estado !== 'abierta') throw new AppError(409, 'cerrada', cv.estado === 'completa' ? 'Ya se completaron los cupos.' : 'Esta convocatoria ya se cerró.');
    if (cv.reserva_estado !== 'confirmada' || new Date(cv.inicio) <= new Date()) throw new AppError(409, 'ya_empezo', 'Este partido ya empezó o se canceló.');
    const previo = (await c.query(`select estado from convocatoria_jugadores where convocatoria_id = $1 and jugador_id = $2`, [id, usuarioId])).rows[0];
    if (previo?.estado === 'rechazado') throw new AppError(409, 'rechazado', 'El capitán ya completó o eligió a otros jugadores.');
    if (previo && previo.estado !== 'retirado') return { estado: previo.estado as string };

    const directo = cv.tipo === 'complejo';
    const estado = directo ? 'aceptado' : 'pendiente';
    await c.query(
      `insert into convocatoria_jugadores (convocatoria_id, jugador_id, estado, codigo) values ($1, $2, $3, $4)
       on conflict (convocatoria_id, jugador_id) do update
         set estado = excluded.estado, codigo = coalesce(convocatoria_jugadores.codigo, excluded.codigo), actualizado_en = now()`,
      [id, usuarioId, estado, await nuevoCodigo(c, id)],
    );
    const nombre = await nombreDe(c, usuarioId);
    if (directo) {
      const n = await contarAceptados(c, id);
      if (n >= cv.cupos) await c.query(`update convocatorias set estado = 'completa' where id = $1`, [id]);
      await avisar(c, cv.creador_id, 'convocatoria_inscrito', `${nombre} se apuntó a tu partido abierto`, `Van ${n} de ${cv.cupos} jugadores.`, id);
    } else {
      await avisar(c, cv.creador_id, 'convocatoria_postulado', `${nombre} quiere jugar contigo`, 'Mira su cromo y acéptalo en la app.', id);
    }
    return { estado };
  });
}

export async function retirarme(usuarioId: string, id: string) {
  return tx(async (c) => {
    const cv = await bloquear(c, id);
    if (new Date(cv.inicio) <= new Date()) throw new AppError(409, 'ya_empezo', 'El partido ya empezó.');
    const r = await c.query(
      `update convocatoria_jugadores set estado = 'retirado', actualizado_en = now()
        where convocatoria_id = $1 and jugador_id = $2 and estado in ('pendiente', 'aceptado') returning 1`,
      [id, usuarioId],
    );
    if (!r.rowCount) throw new AppError(409, 'no_estas', 'No estás apuntado a este partido.');
    if (cv.estado === 'completa') await c.query(`update convocatorias set estado = 'abierta' where id = $1`, [id]);
    const nombre = await nombreDe(c, usuarioId);
    await avisar(c, cv.creador_id, 'convocatoria_retiro', `${nombre} ya no puede jugar`, 'Tu convocatoria sigue abierta para buscar a alguien más.', id);
    return { ok: true };
  });
}

/** El capitán acepta o rechaza a quien se postuló. */
export async function decidir(usuarioId: string, id: string, jugadorId: string, aceptar: boolean) {
  return tx(async (c) => {
    const cv = await bloquear(c, id);
    if (cv.creador_id !== usuarioId) throw prohibido();
    if (cv.estado === 'cerrada') throw new AppError(409, 'cerrada', 'Esta convocatoria ya se cerró.');
    if (aceptar && cv.estado === 'completa') throw new AppError(409, 'completa', 'Ya tienes todos los jugadores que pediste.');
    const r = await c.query(
      `update convocatoria_jugadores set estado = $3, actualizado_en = now()
        where convocatoria_id = $1 and jugador_id = $2 and estado = 'pendiente' returning 1`,
      [id, jugadorId, aceptar ? 'aceptado' : 'rechazado'],
    );
    if (!r.rowCount) throw new AppError(409, 'no_pendiente', 'Ese jugador ya no está esperando respuesta.');
    if (aceptar) {
      const n = await contarAceptados(c, id);
      if (n >= cv.cupos) await c.query(`update convocatorias set estado = 'completa' where id = $1`, [id]);
      const cuando = new Date(cv.inicio).toLocaleTimeString('es-CO', { timeZone: cv.zona_horaria, hour: 'numeric', minute: '2-digit' });
      await avisar(c, jugadorId, 'convocatoria_aceptado', '¡Estás dentro! ⚽', `Juegas en ${cv.complejo} a las ${cuando}. Escríbele al capitán desde la app.`, id);
    }
    return { ok: true };
  });
}

/** Quien convocó cierra la convocatoria. Si es un partido abierto del complejo, la hora se libera. */
export async function cerrar(usuarioId: string, id: string) {
  const cv = await tx(async (c) => {
    const cv = await bloquear(c, id);
    if (cv.creador_id !== usuarioId) throw prohibido();
    if (cv.estado === 'cerrada') return cv;
    await c.query(`update convocatorias set estado = 'cerrada' where id = $1`, [id]);
    await avisarCierre(c, id, cv.complejo);
    return cv;
  });
  if (cv.tipo === 'complejo' && cv.reserva_estado === 'confirmada' && new Date(cv.inicio) > new Date()) {
    await cancelarPorDueno(usuarioId, cv.reserva_id).catch(() => {});
  }
  return { ok: true };
}

async function avisarCierre(c: Cliente | typeof pool, id: string, complejo: string) {
  const { rows } = await c.query(`select jugador_id from convocatoria_jugadores where convocatoria_id = $1 and estado in ('pendiente', 'aceptado')`, [id]);
  for (const j of rows) await avisar(c, j.jugador_id, 'convocatoria_cancelada', 'Se canceló un partido', `El partido en ${complejo} al que te apuntaste se canceló.`, id);
}

/** Si se cancela la reserva (por el jugador o el complejo), su convocatoria se cierra y se avisa. */
export async function cerrarPorReserva(reservaId: string) {
  const { rows } = await pool.query(
    `update convocatorias cv set estado = 'cerrada' from reservas r join canchas ca on ca.id = r.cancha_id join complejos co on co.id = ca.complejo_id
      where cv.reserva_id = $1 and r.id = cv.reserva_id and cv.estado <> 'cerrada' returning cv.id, co.nombre`,
    [reservaId],
  );
  for (const cv of rows) await avisarCierre(pool, cv.id, cv.nombre);
}

/**
 * Quien convocó recibe a un jugador con su código de llegada (al cobrarle su aporte).
 * Esto verifica que jugó: le suma el partido y cuenta para la comisión del partido abierto.
 */
export async function recibirLlegada(usuarioId: string, id: string, codigo: string) {
  return tx(async (c) => {
    const cv = await bloquear(c, id);
    if (cv.creador_id !== usuarioId) throw prohibido();
    const ahora = Date.now();
    if (ahora < new Date(cv.inicio).getTime() - LLEGADA_DESDE_MIN * 60_000) {
      throw new AppError(409, 'aun_no', `Puedes recibir códigos desde ${LLEGADA_DESDE_MIN} minutos antes del partido.`);
    }
    if (ahora > new Date(cv.fin).getTime() + LLEGADA_HASTA_H * 3_600_000) {
      throw new AppError(409, 'tarde', 'Ya pasó el tiempo para recibir códigos de este partido.');
    }
    const { rows } = await c.query(
      `select j.jugador_id, j.asistio, u.nombre from convocatoria_jugadores j join usuarios u on u.id = j.jugador_id
        where j.convocatoria_id = $1 and j.codigo = $2 and j.estado = 'aceptado'`,
      [id, codigo],
    );
    const j = rows[0];
    if (!j) throw new AppError(404, 'codigo_invalido', 'Ese código no es de ningún jugador de este partido. Revísalo con el jugador.');
    if (j.asistio !== true) {
      await c.query(
        `update convocatoria_jugadores set asistio = true, llego_en = now(), actualizado_en = now()
          where convocatoria_id = $1 and jugador_id = $2`,
        [id, j.jugador_id],
      );
      await avisar(c, j.jugador_id, 'llegada_confirmada', '✓ Llegada confirmada', `¡Buen partido en ${cv.complejo}! Este partido ya cuenta en tu cromo.`, id);
    }
    return { jugador: { id: j.jugador_id as string, nombre: (j.nombre as string) || 'Jugador' }, aporte: cv.aporte as number, ya_estaba: j.asistio === true };
  });
}

/**
 * Después de empezar, quien convocó marca a quien no llegó (o lo deshace) y da fair play (1 a 5)
 * a quien llegó. "Llegó" solo se marca con el código del jugador.
 */
export async function calificar(usuarioId: string, id: string, jugadorId: string, d: { asistio?: boolean | null; estrellas?: number }) {
  return tx(async (c) => {
    const cv = await bloquear(c, id);
    if (cv.creador_id !== usuarioId) throw prohibido();
    if (new Date(cv.inicio) > new Date()) throw new AppError(409, 'aun_no', 'Puedes marcar esto cuando empiece el partido.');
    const { rows } = await c.query(
      `select asistio from convocatoria_jugadores where convocatoria_id = $1 and jugador_id = $2 and estado = 'aceptado'`,
      [id, jugadorId],
    );
    if (!rows[0]) throw noEncontrado('El jugador');
    const llego = rows[0].asistio === true;
    if (d.asistio === true && !llego) throw new AppError(409, 'usa_codigo', 'Para confirmar que llegó, escribe el código que el jugador tiene en su app.');
    if (d.estrellas !== undefined && !llego) throw new AppError(409, 'sin_llegada', 'Solo puedes calificar a quien llegó.');
    if (d.asistio === false || d.asistio === null) {
      if (llego) throw new AppError(409, 'ya_llego', 'Este jugador ya entregó su código de llegada.');
      await c.query(
        `update convocatoria_jugadores set asistio = $3, calificacion = null, actualizado_en = now() where convocatoria_id = $1 and jugador_id = $2`,
        [id, jugadorId, d.asistio],
      );
    }
    if (d.estrellas !== undefined) {
      await c.query(
        `update convocatoria_jugadores set calificacion = $3, actualizado_en = now() where convocatoria_id = $1 and jugador_id = $2`,
        [id, jugadorId, d.estrellas],
      );
    }
    return { ok: true };
  });
}

/** Lo que el dueño debe por partidos abiertos (en todos sus complejos). */
export async function deudaDeDueno(usuarioId: string) {
  const { rows } = await pool.query(
    `select count(*) as cobros, coalesce(sum(cp.valor), 0)::int as total
       from cobros_partido cp join complejos co on co.id = cp.complejo_id
      where co.dueno_id = $1 and cp.estado = 'pendiente'`,
    [usuarioId],
  );
  return rows[0] as { cobros: number; total: number };
}

/** Cobros del dueño: los pendientes y los últimos pagados, y a dónde pagar. */
export async function cobrosDeDueno(usuarioId: string) {
  const { rows } = await pool.query(
    `select cp.id, cp.asistentes, cp.aporte, cp.recaudado, cp.comision_pct, cp.valor, cp.estado, cp.referencia,
            cp.creado_en, cp.pagado_en, co.nombre as complejo, ca.nombre as cancha, lower(r.horario) as inicio
       from cobros_partido cp
       join convocatorias cv on cv.id = cp.convocatoria_id
       join reservas r on r.id = cv.reserva_id
       join canchas ca on ca.id = r.cancha_id
       join complejos co on co.id = cp.complejo_id
      where co.dueno_id = $1
      order by cp.estado = 'pendiente' desc, cp.creado_en desc
      limit 30`,
    [usuarioId],
  );
  const pendientes = rows.filter((r) => r.estado === 'pendiente');
  return {
    pendientes,
    historial: rows.filter((r) => r.estado !== 'pendiente'),
    total: pendientes.reduce((a, r) => a + r.valor, 0),
    pagar_a: { nequi: config.cobro.nequi, titular: config.cobro.titular },
  };
}

/**
 * Cuando pasa el tiempo para recibir códigos de un partido abierto, se calcula la comisión
 * sobre los jugadores verificados y se le avisa al dueño. Corre con el mantenimiento.
 */
export async function generarCobros() {
  if (!config.cobrosActivos) return 0;
  const { rows } = await pool.query(
    `with nuevos as (
       insert into cobros_partido (convocatoria_id, complejo_id, asistentes, aporte, recaudado, comision_pct, valor, estado)
       select cv.id, co.id, n.asistentes, cv.aporte, n.asistentes * cv.aporte, co.comision_pct, v.valor,
              case when v.valor = 0 then 'exonerado' else 'pendiente' end
         from convocatorias cv
         join reservas r on r.id = cv.reserva_id
         join canchas ca on ca.id = r.cancha_id
         join complejos co on co.id = ca.complejo_id
         cross join lateral (
           select count(*) filter (where j.asistio)::int as asistentes
             from convocatoria_jugadores j where j.convocatoria_id = cv.id and j.estado = 'aceptado') n
         cross join lateral (select round(n.asistentes * cv.aporte * co.comision_pct / 100)::int as valor) v
        where cv.tipo = 'complejo' and cv.estado <> 'cerrada' and r.estado in ('confirmada', 'completada')
          and upper(r.horario) + make_interval(hours => $1) <= now()
       on conflict (convocatoria_id) do nothing
       returning id, convocatoria_id, complejo_id, asistentes, valor, estado)
     select n.*, co.dueno_id from nuevos n join complejos co on co.id = n.complejo_id`,
    [LLEGADA_HASTA_H],
  );
  for (const r of rows) {
    if (r.estado !== 'pendiente') continue;
    await pool.query(
      `insert into notificaciones (usuario_id, tipo, titulo, cuerpo, datos) values ($1, 'cobro_partido', $2, $3, $4)`,
      [r.dueno_id, `💰 Comisión de tu partido abierto: $${r.valor.toLocaleString('es-CO')}`,
       `Llegaron ${r.asistentes} jugadores. Págala por Nequi para seguir abriendo partidos.`, { url: '/agenda' }],
    );
  }
  return rows.length;
}
