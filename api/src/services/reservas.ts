import { generarCobros } from './convocatorias.js';
import { config } from '../config.js';
import { pool, tx, type Cliente } from '../db.js';
import { AppError, esCruce, horarioOcupado, noEncontrado, prohibido } from '../errores.js';
import { pasarela, type ResultadoPago } from './pasarelas/index.js';

const redondear100 = (n: number) => Math.ceil(n / 100) * 100;

/** Columnas públicas de una reserva. */
export const COLUMNAS_RESERVA = `
  r.id, r.codigo, r.cancha_id, r.jugador_id, r.origen, r.estado,
  lower(r.horario) as inicio, upper(r.horario) as fin,
  r.precio_lista, r.descuento, r.precio_total, r.anticipo, r.pagado,
  r.precio_total - r.pagado as saldo, r.expira_en, r.nombre_contacto, r.motivo_cancelacion, r.creado_en`;

export async function verReserva(id: string, c: Cliente | typeof pool = pool) {
  const { rows } = await c.query(
    `select ${COLUMNAS_RESERVA}, ca.nombre as cancha, ca.tipo as tipo_cancha, co.nombre as complejo, co.direccion
       from reservas r join canchas ca on ca.id = r.cancha_id join complejos co on co.id = ca.complejo_id
      where r.id = $1`,
    [id],
  );
  return rows[0];
}

interface Franja {
  inicio: Date;
  fin: Date;
  estado: string;
  precio_lista: number;
  descuento_pct: number;
  precio: number;
  oferta_id: string | null;
  anticipo_pct: number;
  dueno_id: string;
}

/**
 * Busca la franja que empieza exactamente en `inicio`. Mira el día local y el anterior,
 * porque una franja de 00:00 pertenece al horario del día anterior si cierran tarde.
 */
async function franja(c: Cliente, canchaId: string, inicio: string, desdePanel: boolean): Promise<Franja> {
  const { rows } = await c.query(
    `select d.*, co.anticipo_pct, co.dueno_id
       from canchas ca join complejos co on co.id = ca.complejo_id
       cross join lateral (
         select * from disponibilidad(ca.id, ($2::timestamptz at time zone co.zona_horaria)::date)
         union all
         select * from disponibilidad(ca.id, ($2::timestamptz at time zone co.zona_horaria)::date - 1)
       ) d
      where ca.id = $1 and d.inicio = $2::timestamptz and ($3 or (co.aprobado and co.activo))`,
    [canchaId, inicio, desdePanel],
  );
  if (!rows[0]) throw new AppError(404, 'franja_inexistente', 'Esa cancha no tiene una franja que empiece a esa hora.');
  return rows[0];
}

async function vencerApartados(c: Cliente | typeof pool, canchaId?: string) {
  const r = await c.query(
    `update reservas set estado = 'expirada'
      where estado = 'pendiente_pago' and expira_en <= now() and ($1::uuid is null or cancha_id = $1)`,
    [canchaId ?? null],
  );
  return r.rowCount ?? 0;
}

// ------------------------------------------------------------------ jugador

/** Aparta una franja por unos minutos mientras el jugador paga. */
export async function apartar(usuarioId: string, canchaId: string, inicio: string) {
  if (!config.cobrosActivos) return reservarGratis(usuarioId, canchaId, inicio);
  const id = await tx(async (c) => {
    await vencerApartados(c, canchaId);
    const { rows } = await c.query(
      `select count(*) as n from reservas where jugador_id = $1 and estado = 'pendiente_pago' and expira_en > now()`,
      [usuarioId],
    );
    if (rows[0].n >= config.maxApartados) {
      throw new AppError(429, 'muchos_apartados', 'Ya tienes horarios apartados sin pagar. Págalos o suéltalos primero.');
    }
    const f = await franja(c, canchaId, inicio, false);
    if (f.estado !== 'libre' && f.estado !== 'relampago') throw horarioOcupado();
    try {
      const r = await c.query(
        `insert into reservas (cancha_id, jugador_id, origen, estado, horario, precio_lista, descuento,
                               precio_total, anticipo, oferta_id, expira_en, creado_por)
         values ($1, $2, 'app', 'pendiente_pago', tstzrange($3, $4), $5, $6, $7, $8, $9,
                 now() + make_interval(mins => $10), $2)
         returning id`,
        [canchaId, usuarioId, f.inicio, f.fin, f.precio_lista, f.precio_lista - f.precio, f.precio,
         redondear100((f.precio * f.anticipo_pct) / 100), f.oferta_id, config.apartadoMin],
      );
      return r.rows[0].id as string;
    } catch (e) {
      if (esCruce(e)) throw horarioOcupado();
      throw e;
    }
  });
  return verReserva(id);
}

/** Suelta un apartado sin pagar (el jugador quiere otro horario). */
/**
 * Lanzamiento gratis: la reserva queda confirmada de una, sin pagar en la app; todo se paga
 * en la cancha. Para cuidar a los complejos: un tope de reservas a la vez, y quien falta mucho
 * no puede reservar por un tiempo.
 */
async function reservarGratis(usuarioId: string, canchaId: string, inicio: string) {
  const id = await tx(async (c) => {
    const faltas = await c.query(
      `select count(*) as n, max(fecha) as ultima from (
         select upper(horario) as fecha from reservas where jugador_id = $1 and estado = 'no_show'
         union all
         select upper(r.horario) from convocatoria_jugadores j join convocatorias cv on cv.id = j.convocatoria_id
           join reservas r on r.id = cv.reserva_id where j.jugador_id = $1 and j.asistio = false
       ) x where fecha > now() - make_interval(days => $2)`,
      [usuarioId, config.ausencias.dias],
    );
    if (faltas.rows[0].n >= config.ausencias.max) {
      const hasta = new Date(new Date(faltas.rows[0].ultima).getTime() + config.ausencias.dias * 864e5);
      throw new AppError(403, 'muchas_ausencias',
        `No llegaste a ${faltas.rows[0].n} partidos que reservaste en el último mes. Podrás reservar de nuevo desde el ${hasta.toLocaleDateString('es-CO', { day: 'numeric', month: 'long', timeZone: 'America/Bogota' })}.`);
    }
    const activas = await c.query(
      `select count(*) as n from reservas where jugador_id = $1 and origen = 'app' and estado = 'confirmada' and lower(horario) > now()`,
      [usuarioId],
    );
    if (activas.rows[0].n >= config.maxReservasGratis) {
      throw new AppError(429, 'muchas_reservas', `Ya tienes ${config.maxReservasGratis} reservas por jugar. Juega o cancela una para reservar otra.`);
    }
    const f = await franja(c, canchaId, inicio, false);
    if (f.estado !== 'libre' && f.estado !== 'relampago') throw horarioOcupado();
    try {
      const r = await c.query(
        `insert into reservas (cancha_id, jugador_id, origen, estado, horario, precio_lista, descuento,
                               precio_total, anticipo, oferta_id, creado_por)
         values ($1, $2, 'app', 'confirmada', tstzrange($3, $4), $5, $6, $7, 0, $8, $2)
         returning id`,
        [canchaId, usuarioId, f.inicio, f.fin, f.precio_lista, f.precio_lista - f.precio, f.precio, f.oferta_id],
      );
      const nombre = (await c.query(`select nombre from usuarios where id = $1`, [usuarioId])).rows[0]?.nombre || 'Un jugador';
      await c.query(
        `insert into notificaciones (usuario_id, tipo, titulo, cuerpo, datos)
         select $1, 'reserva_nueva', '📅 Nueva reserva', $2 || ' reservó ' || ca.nombre || ' · ' ||
                to_char($3::timestamptz at time zone co.zona_horaria, 'DD/MM HH24:MI') || '. Paga en la cancha.', $4
           from canchas ca join complejos co on co.id = ca.complejo_id where ca.id = $5`,
        [f.dueno_id, nombre, f.inicio, { url: '/agenda' }, canchaId],
      );
      return r.rows[0].id as string;
    } catch (e) {
      if (esCruce(e)) throw horarioOcupado();
      throw e;
    }
  });
  return verReserva(id);
}

export async function soltar(usuarioId: string, reservaId: string) {
  const r = await pool.query(
    `update reservas set estado = 'cancelada', cancelado_en = now(), motivo_cancelacion = 'Soltado por el jugador'
      where id = $1 and jugador_id = $2 and estado = 'pendiente_pago' returning id`,
    [reservaId, usuarioId],
  );
  if (!r.rowCount) throw new AppError(409, 'estado_invalido', 'Ese apartado ya no está activo.');
  return verReserva(reservaId);
}

/**
 * Empieza el pago de un apartado. Con la pasarela simulada el jugador elige el método en
 * la app; con Mercado Pago o Wompi lo elige en la página de la pasarela (`metodo` vacío).
 */
export async function pagar(usuarioId: string, reservaId: string, modo: 'anticipo' | 'total', metodo?: string) {
  const pas = pasarela();
  const { pago, expiraEn } = await tx(async (c) => {
    const { rows } = await c.query(`select * from reservas where id = $1 for update`, [reservaId]);
    const r = rows[0];
    if (!r || r.jugador_id !== usuarioId) throw noEncontrado('La reserva');
    if (r.estado !== 'pendiente_pago') throw new AppError(409, 'estado_invalido', 'Esta reserva no está esperando pago.');
    if (new Date(r.expira_en) <= new Date()) {
      throw new AppError(410, 'apartado_vencido', 'Se acabó el tiempo para pagar y el horario se liberó.');
    }
    const monto = modo === 'anticipo' && r.anticipo > 0 ? r.anticipo : r.precio_total;
    const p = await c.query(
      `insert into pagos (reserva_id, usuario_id, tipo, monto, metodo, proveedor)
       values ($1, $2, $3, $4, $5, $6) returning id, monto`,
      [r.id, usuarioId, monto === r.precio_total ? 'total' : 'anticipo', monto, metodo ?? 'pasarela', pas.nombre],
    );
    return { pago: p.rows[0] as { id: string; monto: number }, expiraEn: new Date(r.expira_en) };
  });

  let cobro;
  try {
    cobro = await pas.crearCobro({
      pagoId: pago.id,
      monto: pago.monto,
      metodo: metodo ?? '',
      descripcion: `Reserva de cancha ${reservaId.slice(0, 8)}`,
      expiraEn,
    });
  } catch (e) {
    console.error('[pagos] no se pudo crear el cobro', e);
    await pool.query(`update pagos set estado = 'rechazado', nota = 'No se pudo crear el cobro', actualizado_en = now() where id = $1`, [pago.id]);
    throw new AppError(502, 'pasarela_caida', 'No pudimos conectar con la pasarela de pagos. Intenta de nuevo en un momento.');
  }
  if (cobro.aprobado && cobro.refPasarela) {
    await confirmarPago({ pagoId: pago.id, refPasarela: cobro.refPasarela, estado: 'aprobado', monto: pago.monto });
  }

  return {
    pago: { id: pago.id, monto: pago.monto, estado: cobro.aprobado ? 'aprobado' : 'pendiente', checkout_url: cobro.checkoutUrl },
    reserva: await verReserva(reservaId),
  };
}

/** Aplica lo que dice la pasarela sobre un pago (llega por webhook). */
export async function aplicarResultado(res: ResultadoPago) {
  if (res.estado === 'aprobado') return confirmarPago(res);
  if (res.estado === 'rechazado') {
    // Solo si sigue pendiente: en Mercado Pago el jugador puede reintentar y aprobar después.
    await pool.query(
      `update pagos set estado = 'rechazado', actualizado_en = now() where id = $1 and proveedor = $2 and estado = 'pendiente'`,
      [res.pagoId, pasarela().nombre],
    );
  }
}

/**
 * Marca un pago como aprobado y confirma la reserva. Es idempotente: si la pasarela
 * manda el mismo aviso dos veces, no pasa nada. Si el pago llega cuando el apartado
 * ya venció y otro jugador tomó el horario, devuelve el dinero.
 */
export async function confirmarPago(res: ResultadoPago) {
  const aDevolver = await tx(async (c) => {
    const { rows } = await c.query(`select * from pagos where id = $1 and proveedor = $2 for update`, [res.pagoId, pasarela().nombre]);
    const p = rows[0];
    if (!p) {
      console.warn(`[pagos] aviso de un pago que no conocemos: ${res.pagoId}`);
      return null;
    }
    if (p.estado === 'aprobado' && p.proveedor_ref === res.refPasarela) return null; // aviso repetido
    if (p.estado !== 'pendiente' && p.estado !== 'rechazado') {
      if (p.proveedor_ref === res.refPasarela) return null;
      // El jugador pagó dos veces el mismo cobro (pasa con reintentos): se devuelve el segundo.
      const dup = await c.query(
        `insert into pagos (reserva_id, usuario_id, tipo, monto, metodo, proveedor, proveedor_ref, estado, nota)
         values ($1, $2, $3, $4, $5, $6, $7, 'aprobado', 'Pago duplicado') on conflict do nothing returning id`,
        [p.reserva_id, p.usuario_id, p.tipo, res.monto, res.metodo ?? p.metodo, p.proveedor, res.refPasarela],
      );
      if (!dup.rows[0]) return null;
      await c.query(`update reservas set pagado = pagado + $2 where id = $1`, [p.reserva_id, res.monto]);
      return dup.rows[0].id as string;
    }
    if (res.monto < p.monto) {
      console.error(`[pagos] el pago ${p.id} llegó por ${res.monto} y se esperaban ${p.monto}`);
      await c.query(`update pagos set nota = $2 where id = $1`, [p.id, `La pasarela reportó ${res.monto}, se esperaban ${p.monto}`]);
      return null;
    }
    await c.query(
      `update pagos set estado = 'aprobado', proveedor_ref = $2, metodo = coalesce($3, metodo), actualizado_en = now() where id = $1`,
      [p.id, res.refPasarela, res.metodo ?? null],
    );
    const r = (await c.query(`select * from reservas where id = $1 for update`, [p.reserva_id])).rows[0];

    if (r.estado === 'confirmada') {
      await c.query(`update reservas set pagado = pagado + $2 where id = $1`, [r.id, p.monto]);
      return null;
    }
    if (r.estado === 'pendiente_pago' || r.estado === 'expirada') {
      await c.query('savepoint confirmar');
      try {
        await c.query(
          `update reservas set estado = 'confirmada', pagado = pagado + $2, expira_en = null where id = $1`,
          [r.id, p.monto],
        );
        if (r.oferta_id) await c.query(`update ofertas_relampago set activa = false where id = $1`, [r.oferta_id]);
        return null;
      } catch (e) {
        if (!esCruce(e)) throw e;
        await c.query('rollback to savepoint confirmar');
        await c.query(
          `update reservas set motivo_cancelacion = 'El pago llegó tarde y el horario ya estaba tomado' where id = $1`,
          [r.id],
        );
        return p.id as string;
      }
    }
    return p.id as string; // reserva cancelada mientras pagaban
  });
  if (aDevolver) await reembolsarPago(aDevolver);
}

/**
 * Devuelve un pago aprobado. Seguro ante llamadas repetidas. Si la pasarela no permite
 * devolverlo por API (o falla), queda en 'reembolso_pendiente' para que un administrador
 * lo haga a mano. Devuelve el monto que se le debe al jugador.
 */
export async function reembolsarPago(pagoId: string) {
  const { rows } = await pool.query(
    `update pagos set estado = 'reembolso_pendiente', actualizado_en = now()
      where id = $1 and estado = 'aprobado' and tipo <> 'reembolso' returning *`,
    [pagoId],
  );
  const p = rows[0];
  if (!p) return 0;
  const pas = pasarela();
  try {
    if (p.proveedor !== pas.nombre) throw new Error(`El pago se hizo con ${p.proveedor} y ahora la pasarela es ${pas.nombre}`);
    const r = await pas.reembolsar({ pagoId: p.id, refPasarela: p.proveedor_ref, monto: p.monto, metodo: p.metodo });
    if (r.estado === 'hecho') await finalizarReembolso(p.id, r.ref);
    else await pool.query(`update pagos set nota = $2 where id = $1`, [p.id, r.motivo]);
  } catch (e) {
    console.error(`[pagos] no se pudo devolver el pago ${p.id}`, e);
    await pool.query(`update pagos set nota = $2 where id = $1`, [p.id, `Error al devolver: ${(e as Error).message}`.slice(0, 500)]);
  }
  return p.monto as number;
}

/** Registra que la devolución ya se hizo (por API o a mano desde el panel de la pasarela). */
export async function finalizarReembolso(pagoId: string, ref: string) {
  return tx(async (c) => {
    const { rows } = await c.query(
      `update pagos set estado = 'reembolsado', actualizado_en = now()
        where id = $1 and estado = 'reembolso_pendiente' returning *`,
      [pagoId],
    );
    const p = rows[0];
    if (!p) return null;
    await c.query(
      `insert into pagos (reserva_id, usuario_id, tipo, monto, metodo, proveedor, proveedor_ref, estado, pago_origen_id)
       values ($1, $2, 'reembolso', $3, $4, $5, $6, 'aprobado', $7)`,
      [p.reserva_id, p.usuario_id, p.monto, p.metodo, p.proveedor, ref, p.id],
    );
    await c.query(`update reservas set pagado = greatest(pagado - $2, 0) where id = $1`, [p.reserva_id, p.monto]);
    return p;
  });
}

async function reembolsarTodo(reservaId: string) {
  const { rows } = await pool.query(
    `select id from pagos where reserva_id = $1 and estado = 'aprobado' and tipo <> 'reembolso'`,
    [reservaId],
  );
  let total = 0;
  for (const p of rows) total += await reembolsarPago(p.id);
  return total;
}

/** El jugador cancela. Se devuelve lo pagado si faltan más horas que las de la política del complejo. */
export async function cancelarPorJugador(usuarioId: string, reservaId: string) {
  const { reembolsa, horas } = await tx(async (c) => {
    const { rows } = await c.query(
      `select r.*, lower(r.horario) as inicio, co.cancelacion_gratis_horas as horas
         from reservas r join canchas ca on ca.id = r.cancha_id join complejos co on co.id = ca.complejo_id
        where r.id = $1 for update of r`,
      [reservaId],
    );
    const r = rows[0];
    if (!r || r.jugador_id !== usuarioId) throw noEncontrado('La reserva');
    if (r.estado !== 'confirmada' && r.estado !== 'pendiente_pago') {
      throw new AppError(409, 'estado_invalido', 'Esta reserva ya no se puede cancelar.');
    }
    if (new Date(r.inicio) <= new Date()) throw new AppError(409, 'ya_empezo', 'El partido ya empezó.');
    const faltan = (new Date(r.inicio).getTime() - Date.now()) / 36e5;
    await c.query(
      `update reservas set estado = 'cancelada', cancelado_en = now(), motivo_cancelacion = 'Cancelada por el jugador' where id = $1`,
      [r.id],
    );
    return { reembolsa: r.estado === 'confirmada' && faltan >= r.horas, horas: r.horas as number };
  });
  const devuelto = reembolsa ? await reembolsarTodo(reservaId) : 0;
  const reserva = await verReserva(reservaId);
  return {
    reserva,
    reembolso: devuelto,
    mensaje: devuelto
      ? 'Cancelada. Te devolvemos lo que pagaste.'
      : !reserva?.pagado
        ? 'Cancelada. Gracias por avisar a tiempo: así otro equipo puede jugar.'
        : `Cancelada. Faltaban menos de ${horas} horas, así que el anticipo no se devuelve.`,
  };
}

// ------------------------------------------------------------------ dueño

/** Verifica que la cancha sea del usuario. Devuelve datos del complejo. */
export async function duenoDeCancha(c: Cliente | typeof pool, usuarioId: string, canchaId: string) {
  const { rows } = await c.query(
    `select co.id as complejo_id, co.dueno_id from canchas ca join complejos co on co.id = ca.complejo_id where ca.id = $1`,
    [canchaId],
  );
  if (!rows[0]) throw noEncontrado('La cancha');
  if (rows[0].dueno_id !== usuarioId) throw prohibido();
  return rows[0] as { complejo_id: string };
}

/** Reserva que llegó por WhatsApp o teléfono, o un bloqueo (mantenimiento, torneo…). */
export async function reservaManual(
  usuarioId: string,
  canchaId: string,
  d: { inicio: string; nombre_contacto: string; telefono_contacto?: string; tipo: 'manual' | 'bloqueo' },
) {
  const id = await tx(async (c) => {
    await duenoDeCancha(c, usuarioId, canchaId);
    await vencerApartados(c, canchaId);
    const f = await franja(c, canchaId, d.inicio, true);
    if (f.estado !== 'libre' && f.estado !== 'relampago') throw horarioOcupado();
    if (f.oferta_id) await c.query(`update ofertas_relampago set activa = false where id = $1`, [f.oferta_id]);
    const precio = d.tipo === 'bloqueo' ? 0 : f.precio_lista;
    try {
      const r = await c.query(
        `insert into reservas (cancha_id, origen, estado, horario, nombre_contacto, telefono_contacto,
                               precio_lista, precio_total, creado_por)
         values ($1, $2, 'confirmada', tstzrange($3, $4), $5, $6, $7, $7, $8) returning id`,
        [canchaId, d.tipo, f.inicio, f.fin, d.nombre_contacto, d.telefono_contacto ?? null, precio, usuarioId],
      );
      return r.rows[0].id as string;
    } catch (e) {
      if (esCruce(e)) throw horarioOcupado();
      throw e;
    }
  });
  return verReserva(id);
}

/** El dueño cancela una reserva: siempre devuelve lo pagado y, si quiere, la lanza como relámpago. */
export async function cancelarPorDueno(usuarioId: string, reservaId: string, relampagoPct?: number) {
  const r = await tx(async (c) => {
    const { rows } = await c.query(
      `select r.*, lower(r.horario) as inicio from reservas r where r.id = $1 for update`,
      [reservaId],
    );
    const r = rows[0];
    if (!r) throw noEncontrado('La reserva');
    await duenoDeCancha(c, usuarioId, r.cancha_id);
    if (r.estado !== 'confirmada' && r.estado !== 'pendiente_pago') {
      throw new AppError(409, 'estado_invalido', 'Esta reserva ya no se puede cancelar.');
    }
    await c.query(
      `update reservas set estado = 'cancelada', cancelado_en = now(), motivo_cancelacion = 'Cancelada por el complejo' where id = $1`,
      [r.id],
    );
    return r;
  });
  const devuelto = await reembolsarTodo(reservaId);
  let relampago = null;
  if (relampagoPct && new Date(r.inicio) > new Date()) {
    relampago = await lanzarRelampago(usuarioId, r.cancha_id, new Date(r.inicio).toISOString(), relampagoPct);
  }
  return { reserva: await verReserva(reservaId), reembolso: devuelto, relampago };
}

/** Publica una franja libre con descuento y deja avisos para los jugadores cercanos. */
export async function lanzarRelampago(usuarioId: string, canchaId: string, inicio: string, descuentoPct: number) {
  return tx(async (c) => {
    await duenoDeCancha(c, usuarioId, canchaId);
    const f = await franja(c, canchaId, inicio, true);
    if (f.estado === 'relampago') throw new AppError(409, 'ya_es_relampago', 'Esa franja ya tiene descuento.');
    if (f.estado !== 'libre') throw horarioOcupado();
    const o = await c.query(
      `insert into ofertas_relampago (cancha_id, horario, descuento_pct, creada_por)
       values ($1, tstzrange($2, $3), $4, $5) returning id, descuento_pct`,
      [canchaId, f.inicio, f.fin, descuentoPct, usuarioId],
    );
    const precio = Math.round((f.precio_lista * (100 - descuentoPct)) / 100 / 100) * 100;
    const avisos = await c.query(
      `insert into notificaciones (usuario_id, tipo, titulo, cuerpo, datos)
       select u.id, 'relampago', 'Cancha relámpago cerca de ti',
              co.nombre || ' · ' || ca.nombre || ' hoy a las ' ||
                to_char($2::timestamptz at time zone co.zona_horaria, 'HH24:MI') ||
                ' por $' || replace(to_char($3::int, 'FM999G999G999'), ',', '.') || ' (−' || $4 || ' %)',
              jsonb_build_object('cancha_id', ca.id, 'inicio', $2::timestamptz, 'oferta_id', $5::uuid)
         from canchas ca join complejos co on co.id = ca.complejo_id
         join usuarios u on u.ubicacion is not null
                        and st_dwithin(u.ubicacion, co.ubicacion, $6 * 1000)
                        and u.id <> co.dueno_id
        where ca.id = $1`,
      [canchaId, f.inicio, precio, descuentoPct, o.rows[0].id, config.radioRelampagoKm],
    );
    return { oferta_id: o.rows[0].id as string, descuento_pct: descuentoPct, precio, notificados: avisos.rowCount ?? 0 };
  });
}

// ------------------------------------------------------------------ tareas periódicas

/** Libera apartados vencidos y marca como completados los partidos que ya terminaron. */
export async function mantenimiento() {
  const vencidos = await vencerApartados(pool);
  const completadas = await pool.query(
    `update reservas set estado = 'completada' where estado = 'confirmada' and upper(horario) <= now()`,
  );
  const cobros = await generarCobros();
  return { vencidos, completadas: completadas.rowCount ?? 0, cobros };
}
