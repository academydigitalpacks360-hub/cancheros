// Pruebas de punta a punta contra una base de datos PostgreSQL real (se borra y se recrea).
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgres://canchaya:canchaya@localhost:5432/canchaya_test';

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

const { pool } = await import('../src/db.js');
const { migrar } = await import('../src/scripts/migrate.js');
const { crearApp } = await import('../src/app.js');
const { firmarSimulada, crearSimulada } = await import('../src/services/pasarelas/simulada.js');
const { crearMercadoPago } = await import('../src/services/pasarelas/mercadopago.js');
const { crearWompi } = await import('../src/services/pasarelas/wompi.js');
const { usarPasarela } = await import('../src/services/pasarelas/index.js');
const { createHash, createHmac } = await import('node:crypto');
const SECRETO_SIM = 'webhook-solo-para-desarrollo';
const firmar = (cuerpo: unknown) => firmarSimulada(SECRETO_SIM, cuerpo);
const { mantenimiento } = await import('../src/services/reservas.js');
const { config } = await import('../src/config.js');
// La mayoría de las pruebas son del modo con cobros; el lanzamiento gratis tiene la suya al final.
config.cobrosActivos = true;

const app = crearApp();
let n = 0;

async function api(method: string, url: string, token?: string, body?: unknown) {
  const r = await app.inject({
    method: method as 'GET',
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(body !== undefined ? { payload: body as object } : {}),
  });
  return { status: r.statusCode, body: r.json() };
}

async function nuevoUsuario(nombre: string) {
  const telefono = `+5730000${String(++n).padStart(5, '0')}`;
  const otp = await api('POST', '/auth/otp', undefined, { telefono });
  const v = await api('POST', '/auth/verificar', undefined, { telefono, codigo: otp.body.codigo_dev, nombre });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return { token: v.body.token as string, id: v.body.usuario.id as string };
}

// Mañana en Bogotá, para que ninguna franja esté en el pasado.
const manana = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(Date.now() + 86_400_000);
const a = (hora: number) => `${manana}T${String(hora).padStart(2, '0')}:00:00-05:00`;
const BOGOTA = { lat: 4.685, lng: -74.05 };

let admin: { token: string; id: string };
let dueno: { token: string; id: string };
let jugador: { token: string; id: string };
let complejoId: string;
let canchaId: string;

before(async () => {
  await pool.query('drop schema public cascade; create schema public;');
  await migrar(true);
  admin = await nuevoUsuario('Admin');
  await pool.query('update usuarios set es_admin = true where id = $1', [admin.id]);
  dueno = await nuevoUsuario('Dueña');
  jugador = await nuevoUsuario('Ana');
});

after(async () => {
  await app.close();
  await pool.end();
});

describe('Cancheros API', () => {
  test('login con código por SMS', async () => {
    const me = await api('GET', '/me', jugador.token);
    assert.equal(me.body.nombre, 'Ana');
    const mal = await api('POST', '/auth/verificar', undefined, { telefono: '+573009999999', codigo: '000000' });
    assert.equal(mal.status, 401);
    assert.equal((await api('GET', '/me')).status, 401);
  });

  test('un complejo solo aparece en la app cuando un admin lo aprueba', async () => {
    const co = await api('POST', '/complejos', dueno.token, { nombre: 'El Potrero', direccion: 'Calle 100', ciudad: 'Bogotá', ...BOGOTA });
    assert.equal(co.status, 201);
    complejoId = co.body.id;
    const ca = await api('POST', `/complejos/${complejoId}/canchas`, dueno.token, {
      nombre: 'Cancha 1', tipo: 'F5', precio_hora: 90000,
      horarios: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abre: '08:00', cierra: '00:00' })),
    });
    assert.equal(ca.status, 201, JSON.stringify(ca.body));
    canchaId = ca.body.id;

    const antes = await api('GET', `/canchas?lat=4.69&lng=-74.055`);
    assert.equal(antes.body.canchas.length, 0);
    assert.equal((await api('POST', `/admin/complejos/${complejoId}/aprobar`, dueno.token)).status, 403);
    assert.equal((await api('POST', `/admin/complejos/${complejoId}/aprobar`, admin.token)).status, 200);
    const despues = await api('GET', `/canchas?lat=4.69&lng=-74.055&tipo=F5`);
    assert.equal(despues.body.canchas.length, 1);
    assert.ok(despues.body.canchas[0].km < 1);
    assert.equal((await api('GET', `/canchas?lat=4.69&lng=-74.055&tipo=F8`)).body.canchas.length, 0);
  });

  test('disponibilidad: 16 franjas de 8:00 a medianoche', async () => {
    const d = await api('GET', `/canchas/${canchaId}/disponibilidad?fecha=${manana}`);
    assert.equal(d.body.franjas.length, 16);
    assert.ok(d.body.franjas.every((f: { estado: string; precio: number }) => f.estado === 'libre' && f.precio === 90000));
  });

  let reservaAna: string;
  test('apartar y pagar el anticipo confirma la reserva', async () => {
    const r = await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: a(20) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.estado, 'pendiente_pago');
    assert.equal(r.body.anticipo, 27000);
    reservaAna = r.body.id;
    const p = await api('POST', `/reservas/${reservaAna}/pagar`, jugador.token, { modo: 'anticipo', metodo: 'nequi' });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    assert.equal(p.body.reserva.estado, 'confirmada');
    assert.equal(p.body.reserva.pagado, 27000);
    assert.equal(p.body.reserva.saldo, 63000);
    const v = await api('GET', `/reservas/${reservaAna}`, jugador.token);
    assert.equal(v.body.codigo, p.body.reserva.codigo);
    assert.equal((await api('GET', `/reservas/${reservaAna}`, dueno.token)).status, 404);
    const d = await api('GET', `/canchas/${canchaId}/disponibilidad?fecha=${manana}`);
    assert.equal(d.body.franjas.find((f: { inicio: string }) => f.inicio === new Date(a(20)).toISOString()).estado, 'ocupada');
  });

  let apartadoGanador: string;
  test('8 jugadores apartan la misma franja a la vez: solo uno lo logra', async () => {
    const js = await Promise.all(Array.from({ length: 8 }, (_, i) => nuevoUsuario(`J${i}`)));
    const rs = await Promise.all(js.map((j) => api('POST', '/reservas', j.token, { cancha_id: canchaId, inicio: a(21) })));
    const ok = rs.filter((r) => r.status === 201);
    assert.equal(ok.length, 1);
    assert.equal(rs.filter((r) => r.status === 409).length, 7);
    apartadoGanador = ok[0].body.id;
  });

  test('un apartado vencido libera la franja', async () => {
    const otro = await nuevoUsuario('Otro');
    assert.equal((await api('POST', '/reservas', otro.token, { cancha_id: canchaId, inicio: a(21) })).status, 409);
    await pool.query(`update reservas set expira_en = now() - interval '1 second' where id = $1`, [apartadoGanador]);
    const r = await api('POST', '/reservas', otro.token, { cancha_id: canchaId, inicio: a(21) });
    assert.equal(r.status, 201);
    const viejo = await pool.query(`select estado from reservas where id = $1`, [apartadoGanador]);
    assert.equal(viejo.rows[0].estado, 'expirada');
  });

  test('nadie puede acaparar: máximo 2 apartados sin pagar', async () => {
    const j = await nuevoUsuario('Acaparador');
    assert.equal((await api('POST', '/reservas', j.token, { cancha_id: canchaId, inicio: a(9) })).status, 201);
    const b = await api('POST', '/reservas', j.token, { cancha_id: canchaId, inicio: a(10) });
    assert.equal(b.status, 201);
    assert.equal((await api('POST', '/reservas', j.token, { cancha_id: canchaId, inicio: a(11) })).status, 429);
    assert.equal((await api('POST', `/reservas/${b.body.id}/soltar`, j.token)).status, 200);
    assert.equal((await api('POST', '/reservas', j.token, { cancha_id: canchaId, inicio: a(11) })).status, 201);
  });

  test('una franja que no existe se rechaza', async () => {
    const r = await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: `${manana}T20:30:00-05:00` });
    assert.equal(r.status, 404);
    const v = await api('POST', '/reservas', jugador.token, { cancha_id: 'no-es-uuid' });
    assert.equal(v.status, 400);
    assert.ok(v.body.detalles.length >= 1);
  });

  test('la reserva por WhatsApp del dueño cierra la franja en la app', async () => {
    const m = await api('POST', `/dueno/canchas/${canchaId}/reservas`, dueno.token, { inicio: a(22), nombre_contacto: 'Carlos (WhatsApp)' });
    assert.equal(m.status, 201, JSON.stringify(m.body));
    assert.equal(m.body.estado, 'confirmada');
    assert.equal((await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: a(22) })).status, 409);
    assert.equal((await api('POST', `/dueno/canchas/${canchaId}/reservas`, jugador.token, { inicio: a(23), nombre_contacto: 'X' })).status, 403);
    assert.equal((await api('GET', `/dueno/complejos/${complejoId}/agenda`, jugador.token)).status, 403);
  });

  test('el dueño cancela y lanza relámpago: reembolso y aviso a jugadores cercanos', async () => {
    const cerca = await nuevoUsuario('Vecino');
    await api('PUT', '/me/ubicacion', cerca.token, { lat: 4.69, lng: -74.055 });
    const lejos = await nuevoUsuario('Lejano');
    await api('PUT', '/me/ubicacion', lejos.token, { lat: 6.25, lng: -75.57 }); // Medellín

    const c = await api('POST', `/dueno/reservas/${reservaAna}/cancelar`, dueno.token, { relampago_pct: 30 });
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.equal(c.body.reembolso, 27000);
    assert.equal(c.body.relampago.precio, 63000);
    const avisos = await pool.query(`select usuario_id, cuerpo from notificaciones where tipo = 'relampago'`);
    assert.deepEqual(avisos.rows.map((r) => r.usuario_id), [cerca.id]);
    assert.match(avisos.rows[0].cuerpo, /\$63\.000/);

    const r = await api('POST', '/reservas', cerca.token, { cancha_id: canchaId, inicio: a(20) });
    assert.equal(r.status, 201);
    assert.equal(r.body.precio_total, 63000);
    assert.equal(r.body.descuento, 27000);
  });

  test('cancelar con tiempo devuelve todo; tarde no devuelve el anticipo', async () => {
    const r = await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: a(12) });
    await api('POST', `/reservas/${r.body.id}/pagar`, jugador.token, { modo: 'total', metodo: 'tarjeta' });
    const c = await api('POST', `/reservas/${r.body.id}/cancelar`, jugador.token);
    assert.equal(c.body.reembolso, 90000);

    await pool.query(`update complejos set cancelacion_gratis_horas = 48 where id = $1`, [complejoId]);
    const r2 = await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: a(15) });
    await api('POST', `/reservas/${r2.body.id}/pagar`, jugador.token, { modo: 'anticipo', metodo: 'nequi' });
    const c2 = await api('POST', `/reservas/${r2.body.id}/cancelar`, jugador.token);
    assert.equal(c2.body.reembolso, 0);
    assert.match(c2.body.mensaje, /48 horas/);
    await pool.query(`update complejos set cancelacion_gratis_horas = 3 where id = $1`, [complejoId]);
  });

  test('PSE: se confirma por webhook firmado, y un webhook repetido no cobra dos veces', async () => {
    const r = await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: a(13) });
    const p = await api('POST', `/reservas/${r.body.id}/pagar`, jugador.token, { modo: 'anticipo', metodo: 'pse' });
    assert.equal(p.body.pago.estado, 'pendiente');
    assert.ok(p.body.pago.checkout_url);
    const cuerpo = { pago_id: p.body.pago.id, estado: 'aprobado', monto: 27000 };
    const malo = await app.inject({ method: 'POST', url: '/webhooks/pagos/simulado', payload: cuerpo, headers: { 'x-firma': 'falsa' } });
    assert.equal(malo.statusCode, 401);
    const otra = await app.inject({ method: 'POST', url: '/webhooks/pagos/wompi', payload: cuerpo });
    assert.equal(otra.statusCode, 404);
    for (let i = 0; i < 2; i++) {
      const w = await app.inject({ method: 'POST', url: '/webhooks/pagos/simulado', payload: cuerpo, headers: { 'x-firma': firmar(cuerpo) } });
      assert.equal(w.statusCode, 200);
    }
    const res = await pool.query(`select estado, pagado from reservas where id = $1`, [r.body.id]);
    assert.deepEqual(res.rows[0], { estado: 'confirmada', pagado: 27000 });
  });

  test('si el pago llega tarde y otro ya tomó la franja, se devuelve el dinero', async () => {
    const lento = await nuevoUsuario('Lento');
    const r = await api('POST', '/reservas', lento.token, { cancha_id: canchaId, inicio: a(14) });
    const p = await api('POST', `/reservas/${r.body.id}/pagar`, lento.token, { modo: 'anticipo', metodo: 'pse' });
    await pool.query(`update reservas set expira_en = now() - interval '1 second' where id = $1`, [r.body.id]);
    await mantenimiento();

    const rapido = await nuevoUsuario('Rápido');
    const r2 = await api('POST', '/reservas', rapido.token, { cancha_id: canchaId, inicio: a(14) });
    await api('POST', `/reservas/${r2.body.id}/pagar`, rapido.token, { modo: 'anticipo', metodo: 'nequi' });

    const cuerpo = { pago_id: p.body.pago.id, estado: 'aprobado', monto: 27000 };
    await app.inject({ method: 'POST', url: '/webhooks/pagos/simulado', payload: cuerpo, headers: { 'x-firma': firmar(cuerpo) } });
    const pago = await pool.query(`select estado from pagos where id = $1`, [p.body.pago.id]);
    assert.equal(pago.rows[0].estado, 'reembolsado');
    const res = await pool.query(`select estado, pagado from reservas where id = $1`, [r.body.id]);
    assert.deepEqual(res.rows[0], { estado: 'expirada', pagado: 0 });
  });

  test('resumen del dueño: ocupación, ingresos y comisión', async () => {
    const ag = await api('GET', `/dueno/complejos/${complejoId}/agenda?fecha=${manana}`, dueno.token);
    const franjas = ag.body.canchas[0].franjas as { estado: string; reserva: { origen: string } | null }[];
    const s = await api('GET', `/dueno/complejos/${complejoId}/resumen?fecha=${manana}`, dueno.token);
    assert.equal(s.status, 200);
    assert.equal(s.body.franjas, 16);
    assert.equal(s.body.ocupadas, franjas.filter((f) => f.reserva).length);
    assert.equal(s.body.reservas_manuales, 1);
    const totales = await pool.query(
      `select coalesce(sum(precio_total) filter (where origen = 'app' and estado = 'confirmada'), 0) as app,
              coalesce(sum(precio_total) filter (where estado = 'confirmada'), 0) as todo
         from reservas where cancha_id = $1`,
      [canchaId],
    );
    assert.equal(s.body.ingresos, totales.rows[0].todo);
    assert.equal(s.body.comision, Math.round(totales.rows[0].app * 0.1));
    assert.equal(s.body.neto, s.body.ingresos - s.body.comision);
  });

  test('el dueño edita el complejo y sus canchas', async () => {
    const co = await api('PATCH', `/dueno/complejos/${complejoId}`, dueno.token, { anticipo_pct: 50, telefono: '+573001112233' });
    assert.equal(co.status, 200);
    assert.equal(co.body.anticipo_pct, 50);
    assert.equal((await api('PATCH', `/dueno/complejos/${complejoId}`, jugador.token, { anticipo_pct: 0 })).status, 403);
    // La comisión no la puede cambiar el dueño: el campo se ignora.
    assert.equal((await api('PATCH', `/dueno/complejos/${complejoId}`, dueno.token, { comision_pct: 0 })).body.comision_pct, 10);

    const lista = await api('GET', `/dueno/complejos/${complejoId}/canchas`, dueno.token);
    assert.equal(lista.body.canchas.length, 1);
    assert.equal(lista.body.canchas[0].horarios.length, 7);
    assert.deepEqual(lista.body.canchas[0].horarios[0], { dia_semana: 0, abre: '08:00', cierra: '00:00' });

    const ca = await api('PATCH', `/dueno/canchas/${canchaId}`, dueno.token, { precio_hora: 95000 });
    assert.equal(ca.body.precio_hora, 95000);
    const d = await api('GET', `/canchas/${canchaId}/disponibilidad?fecha=${manana}`);
    assert.ok(d.body.franjas.some((f: { estado: string; precio: number }) => f.estado === 'libre' && f.precio === 95000));
    assert.equal((await api('PATCH', `/dueno/canchas/${canchaId}`, jugador.token, { precio_hora: 1 })).status, 403);

    const flash = await api('POST', `/dueno/canchas/${canchaId}/relampago`, dueno.token, { inicio: a(8), descuento_pct: 20 });
    assert.equal(flash.status, 201);
    const ag = await api('GET', `/dueno/complejos/${complejoId}/agenda?fecha=${manana}`, dueno.token);
    const f8 = ag.body.canchas[0].franjas.find((f: { inicio: string }) => f.inicio === new Date(a(8)).toISOString());
    assert.equal(f8.oferta_id, flash.body.oferta_id);
    assert.equal((await api('DELETE', `/dueno/ofertas/${f8.oferta_id}`, dueno.token)).status, 200);
    await api('PATCH', `/dueno/complejos/${complejoId}`, dueno.token, { anticipo_pct: 30 });
    await api('PATCH', `/dueno/canchas/${canchaId}`, dueno.token, { precio_hora: 90000 });
  });

  test('mis reservas', async () => {
    const m = await api('GET', '/me/reservas', jugador.token);
    assert.ok(m.body.reservas.length >= 3);
    assert.ok(m.body.reservas.every((r: { estado: string }) => r.estado !== 'expirada'));
  });
});

/** fetch falso: responde según método y ruta, y anota lo que se le pidió. */
function httpFalso(rutas: Record<string, (cuerpo: any, headers: Record<string, string>) => unknown>) {
  const llamadas: { metodo: string; url: string; cuerpo: any; headers: Record<string, string> }[] = [];
  const http = (async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? 'GET';
    const cuerpo = init.body ? JSON.parse(String(init.body)) : undefined;
    const headers = (init.headers ?? {}) as Record<string, string>;
    llamadas.push({ metodo, url, cuerpo, headers });
    const clave = Object.keys(rutas).find((k) => {
      const [m, patron] = k.split(' ');
      return m === metodo && new RegExp(`^${patron}$`).test(url);
    });
    if (!clave) return new Response('no encontrado', { status: 404 });
    return Response.json(rutas[clave](cuerpo, headers));
  }) as typeof fetch;
  return { http, llamadas };
}

describe('Pasarelas reales (con respuestas simuladas, sin red)', () => {
  after(() => usarPasarela(crearSimulada(SECRETO_SIM)));

  test('la app sabe si el método se elige en la app o en la pasarela', async () => {
    assert.deepEqual((await api('GET', '/pagos/config')).body, { pasarela: 'simulado', metodos: ['nequi', 'pse', 'tarjeta'] });
    assert.equal((await api('POST', `/reservas/00000000-0000-0000-0000-000000000000/pagar`, jugador.token, { modo: 'total', metodo: 'bitcoin' })).status, 400);
  });

  test('Mercado Pago: preferencia, webhook firmado, consulta del pago y devolución', async () => {
    const pagosMP: Record<string, any> = {};
    const { http, llamadas } = httpFalso({
      'POST https://api.mercadopago.com/checkout/preferences': () => ({ id: 'pref-1', init_point: 'https://www.mercadopago.com.co/checkout/v1/redirect?pref_id=pref-1' }),
      'GET https://api.mercadopago.com/v1/payments/\\d+': (_c, _h) => pagosMP[llamadas.at(-1)!.url.split('/').pop()!],
      'POST https://api.mercadopago.com/v1/payments/\\d+/refunds': () => ({ id: 777, status: 'approved' }),
    });
    usarPasarela(crearMercadoPago({ accessToken: 'TEST-token', webhookSecret: 'secreto-mp', urlNotificacion: 'https://api.ejemplo.co/webhooks/pagos/mercadopago', urlRetorno: 'cancheros://pago', http }));
    assert.deepEqual((await api('GET', '/pagos/config')).body, { pasarela: 'mercadopago', metodos: [] });

    const r = await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: a(16) });
    const p = await api('POST', `/reservas/${r.body.id}/pagar`, jugador.token, { modo: 'total' });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    assert.equal(p.body.pago.estado, 'pendiente');
    assert.match(p.body.pago.checkout_url, /mercadopago\.com\.co/);
    const pref = llamadas[0];
    assert.equal(pref.headers.authorization, 'Bearer TEST-token');
    assert.equal(pref.cuerpo.external_reference, p.body.pago.id);
    assert.equal(pref.cuerpo.items[0].unit_price, 90000);
    assert.equal(pref.cuerpo.items[0].currency_id, 'COP');
    assert.equal(pref.cuerpo.expires, true);

    const avisar = (dataId: string, firma?: string) => {
      const ts = String(Date.now());
      const requestId = 'req-' + dataId;
      const v1 = firma ?? createHmac('sha256', 'secreto-mp').update(`id:${dataId};request-id:${requestId};ts:${ts};`).digest('hex');
      return app.inject({
        method: 'POST',
        url: `/webhooks/pagos/mercadopago?data.id=${dataId}&type=payment`,
        headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': requestId },
        payload: { action: 'payment.updated', type: 'payment', data: { id: dataId } },
      });
    };

    // Primer intento rechazado, el jugador reintenta y se aprueba.
    pagosMP['111'] = { id: 111, status: 'rejected', external_reference: p.body.pago.id, transaction_amount: 90000, payment_type_id: 'credit_card' };
    pagosMP['222'] = { id: 222, status: 'approved', external_reference: p.body.pago.id, transaction_amount: 90000, payment_method_id: 'pse', payment_type_id: 'bank_transfer' };
    assert.equal((await avisar('222', 'f'.repeat(64))).statusCode, 401);
    assert.equal((await avisar('111')).statusCode, 200);
    assert.equal((await pool.query(`select estado from pagos where id = $1`, [p.body.pago.id])).rows[0].estado, 'rechazado');
    for (let i = 0; i < 2; i++) assert.equal((await avisar('222')).statusCode, 200);
    const pago = (await pool.query(`select estado, metodo, proveedor_ref from pagos where id = $1`, [p.body.pago.id])).rows[0];
    assert.deepEqual(pago, { estado: 'aprobado', metodo: 'pse', proveedor_ref: '222' });
    assert.deepEqual((await pool.query(`select estado, pagado from reservas where id = $1`, [r.body.id])).rows[0], { estado: 'confirmada', pagado: 90000 });

    // Otros avisos (por ejemplo, de órdenes) se ignoran.
    const orden = await app.inject({ method: 'POST', url: '/webhooks/pagos/mercadopago?topic=merchant_order&id=5', payload: {} });
    assert.equal(orden.statusCode, 200);

    // Cancela con tiempo: la devolución se pide a Mercado Pago, con llave de idempotencia.
    const c = await api('POST', `/reservas/${r.body.id}/cancelar`, jugador.token);
    assert.equal(c.body.reembolso, 90000);
    const dev = llamadas.find((l) => l.url.endsWith('/v1/payments/222/refunds'))!;
    assert.deepEqual(dev.cuerpo, { amount: 90000 });
    assert.equal(dev.headers['x-idempotency-key'], `reembolso-${p.body.pago.id}`);
    assert.equal((await pool.query(`select estado from pagos where id = $1`, [p.body.pago.id])).rows[0].estado, 'reembolsado');
  });

  test('Mercado Pago caído: el jugador ve un error claro y el apartado sigue', async () => {
    const { http } = httpFalso({});
    usarPasarela(crearMercadoPago({ accessToken: 'x', webhookSecret: 'x', urlNotificacion: 'x', urlRetorno: 'x', http }));
    const r = await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: a(17) });
    const p = await api('POST', `/reservas/${r.body.id}/pagar`, jugador.token, { modo: 'total' });
    assert.equal(p.status, 502);
    assert.equal(p.body.error, 'pasarela_caida');
    assert.equal((await api('GET', `/reservas/${r.body.id}`, jugador.token)).body.estado, 'pendiente_pago');
    await api('POST', `/reservas/${r.body.id}/soltar`, jugador.token);
  });

  test('Wompi: enlace firmado, evento con checksum y devolución manual desde el panel de admin', async () => {
    const transacciones: Record<string, any> = {};
    const { http } = httpFalso({
      'GET https://sandbox.wompi.co/v1/transactions/.+': () => ({ data: transacciones[Object.keys(transacciones)[0]] }),
    });
    const llaves = { publicKey: 'pub_test_abc', integritySecret: 'test_integrity_xyz', eventsSecret: 'test_events_123' };
    usarPasarela(crearWompi({ ...llaves, urlRetorno: 'cancheros://pago', http }));

    const r = await api('POST', '/reservas', jugador.token, { cancha_id: canchaId, inicio: a(18) });
    const p = await api('POST', `/reservas/${r.body.id}/pagar`, jugador.token, { modo: 'anticipo' });
    assert.equal(p.status, 200, JSON.stringify(p.body));
    const url = new URL(p.body.pago.checkout_url);
    assert.equal(url.origin + url.pathname, 'https://checkout.wompi.co/p/');
    const q = url.searchParams;
    assert.equal(q.get('reference'), p.body.pago.id);
    assert.equal(q.get('amount-in-cents'), '2700000');
    const integridad = createHash('sha256').update(`${p.body.pago.id}2700000COP${q.get('expiration-time')}${llaves.integritySecret}`).digest('hex');
    assert.equal(q.get('signature:integrity'), integridad);

    const t = { id: '1234-1610641025-49201', status: 'APPROVED', reference: p.body.pago.id, amount_in_cents: 2700000, payment_method_type: 'NEQUI' };
    transacciones[t.id] = t;
    const timestamp = 1734567890;
    const checksum = createHash('sha256').update(`${t.id}${t.status}${t.amount_in_cents}${timestamp}${llaves.eventsSecret}`).digest('hex');
    const evento = (cs: string) => ({
      event: 'transaction.updated',
      data: { transaction: t },
      environment: 'test',
      signature: { properties: ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'], checksum: cs },
      timestamp,
    });
    assert.equal((await app.inject({ method: 'POST', url: '/webhooks/pagos/wompi', payload: evento('0'.repeat(64)) })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/webhooks/pagos/wompi', payload: evento(checksum.toUpperCase()) })).statusCode, 200);
    assert.deepEqual((await pool.query(`select estado, pagado from reservas where id = $1`, [r.body.id])).rows[0], { estado: 'confirmada', pagado: 27000 });
    assert.equal((await pool.query(`select metodo from pagos where id = $1`, [p.body.pago.id])).rows[0].metodo, 'nequi');

    // El dueño cancela: Wompi no devuelve por API, queda pendiente para el admin.
    const c = await api('POST', `/dueno/reservas/${r.body.id}/cancelar`, dueno.token, {});
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.equal(c.body.reembolso, 27000);
    const pend = await api('GET', '/admin/reembolsos', admin.token);
    assert.equal(pend.body.reembolsos.length, 1);
    assert.equal(pend.body.reembolsos[0].id, p.body.pago.id);
    assert.match(pend.body.reembolsos[0].nota, /panel de comercios/);
    assert.equal((await api('GET', '/admin/reembolsos', jugador.token)).status, 403);

    const hecho = await api('POST', `/admin/reembolsos/${p.body.pago.id}/hecho`, admin.token, { ref: 'WOMPI-DEV-99' });
    assert.equal(hecho.status, 200);
    assert.equal((await api('POST', `/admin/reembolsos/${p.body.pago.id}/hecho`, admin.token, { ref: 'otra' })).status, 409);
    assert.equal((await api('GET', '/admin/reembolsos', admin.token)).body.reembolsos.length, 0);
    assert.equal((await pool.query(`select pagado from reservas where id = $1`, [r.body.id])).rows[0].pagado, 0);
  });
});

describe('Cromo del jugador', () => {
  test('número y posición al registrarse, y edición del perfil', async () => {
    const telefono = '+573009998877';
    const otp = await api('POST', '/auth/otp', undefined, { telefono });
    const v = await api('POST', '/auth/verificar', undefined, { telefono, codigo: otp.body.codigo_dev, nombre: 'Juan', numero_camiseta: 10, posicion: 'delantero' });
    assert.equal(v.status, 200, JSON.stringify(v.body));
    const me = await api('GET', '/me', v.body.token);
    assert.equal(me.body.numero_camiseta, 10);
    assert.equal(me.body.posicion, 'delantero');
    assert.equal(me.body.foto_url, null);

    assert.equal((await api('POST', '/auth/verificar', undefined, { telefono, codigo: '000000', numero_camiseta: 100 })).status, 400);
    assert.equal((await api('POST', '/auth/verificar', undefined, { telefono, codigo: '000000', posicion: 'portero' })).status, 400);

    const p = await api('PATCH', '/me', v.body.token, { numero_camiseta: 7, posicion: 'mediocampista', nombre: 'Juan Pablo' });
    assert.equal(p.status, 200);
    assert.deepEqual([p.body.numero_camiseta, p.body.posicion, p.body.nombre], [7, 'mediocampista', 'Juan Pablo']);
    assert.equal((await api('PATCH', '/me', v.body.token, { numero_camiseta: null })).body.numero_camiseta, null);
    // No se pueden cambiar otros campos (como volverse admin).
    assert.equal((await api('PATCH', '/me', v.body.token, { es_admin: true })).status, 400);
  });

  test('subir, ver y quitar la foto', async () => {
    const j = await nuevoUsuario('Foto');
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);
    const f = await api('PUT', '/me/foto', j.token, { imagen: jpeg.toString('base64') });
    assert.equal(f.status, 200, JSON.stringify(f.body));
    assert.match(f.body.foto_url, new RegExp(`^/usuarios/${j.id}/foto\\?v=1$`));

    const img = await app.inject({ method: 'GET', url: f.body.foto_url });
    assert.equal(img.statusCode, 200);
    assert.equal(img.headers['content-type'], 'image/jpeg');
    assert.deepEqual(img.rawPayload, jpeg);

    // Una foto nueva cambia la dirección, para que el celular no muestre la vieja.
    const f2 = await api('PUT', '/me/foto', j.token, { imagen: 'data:image/jpeg;base64,' + jpeg.toString('base64') });
    assert.match(f2.body.foto_url, /\?v=2$/);

    const mala = await api('PUT', '/me/foto', j.token, { imagen: Buffer.alloc(500, 1).toString('base64') });
    assert.equal(mala.status, 400);
    assert.equal(mala.body.error, 'foto_invalida');
    assert.equal((await api('PUT', '/me/foto', undefined, { imagen: jpeg.toString('base64') })).status, 401);

    const q = await api('DELETE', '/me/foto', j.token);
    assert.equal(q.body.foto_url, null);
    assert.equal((await app.inject({ method: 'GET', url: `/usuarios/${j.id}/foto` })).statusCode, 404);
  });
});

describe('Fotos de canchas, términos y soporte', () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 3)]).toString('base64');

  test('el dueño sube hasta 6 fotos, el jugador las ve y otro dueño no puede tocarlas', async () => {
    const r = await api('POST', `/dueno/canchas/${canchaId}/fotos`, dueno.token, { imagen: jpeg });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.fotos.length, 1);
    for (let i = 0; i < 5; i++) await api('POST', `/dueno/canchas/${canchaId}/fotos`, dueno.token, { imagen: jpeg });
    const septima = await api('POST', `/dueno/canchas/${canchaId}/fotos`, dueno.token, { imagen: jpeg });
    assert.equal(septima.status, 409);
    assert.equal(septima.body.error, 'muchas_fotos');

    const detalle = await api('GET', `/canchas/${canchaId}`);
    assert.equal(detalle.body.fotos.length, 6);
    assert.match(detalle.body.fotos[0], /^\/fotos\/[0-9a-f-]{36}$/);
    const img = await app.inject({ method: 'GET', url: detalle.body.fotos[0] });
    assert.equal(img.statusCode, 200);
    assert.equal(img.headers['content-type'], 'image/jpeg');
    const busqueda = await api('GET', `/canchas?lat=${BOGOTA.lat}&lng=${BOGOTA.lng}`);
    assert.equal(busqueda.body.canchas.find((c: { id: string }) => c.id === canchaId).fotos.length, 6);

    const intruso = await nuevoUsuario('Intruso');
    assert.equal((await api('POST', `/dueno/canchas/${canchaId}/fotos`, intruso.token, { imagen: jpeg })).status, 403);
    const fotoId = r.body.fotos[0].id;
    assert.equal((await api('DELETE', `/dueno/fotos/${fotoId}`, intruso.token)).status, 403);
    assert.equal((await api('POST', `/dueno/canchas/${canchaId}/fotos`, dueno.token, { imagen: Buffer.alloc(300, 1).toString('base64') })).status, 400);

    const borrada = await api('DELETE', `/dueno/fotos/${fotoId}`, dueno.token);
    assert.equal(borrada.status, 200);
    assert.equal(borrada.body.fotos.length, 5);
    assert.equal((await app.inject({ method: 'GET', url: `/fotos/${fotoId}` })).statusCode, 404);
    const lista = await api('GET', `/dueno/complejos/${complejoId}/canchas`, dueno.token);
    assert.equal(lista.body.canchas.find((c: { id: string }) => c.id === canchaId).fotos.length, 5);
  });

  test('términos, privacidad y configuración de soporte', async () => {
    for (const doc of ['terminos', 'privacidad']) {
      const p = await app.inject({ method: 'GET', url: `/legal/${doc}` });
      assert.equal(p.statusCode, 200);
      assert.match(p.headers['content-type'] as string, /text\/html/);
      assert.match(p.body, doc === 'terminos' ? /Términos y condiciones/ : /Ley 1581 de 2012/);
    }
    assert.equal((await app.inject({ method: 'GET', url: '/legal/otro' })).statusCode, 400);
    const c = await api('GET', '/config/app');
    assert.equal(c.body.terminos_url, '/legal/terminos');
    assert.ok('soporte_whatsapp' in c.body);
  });

  test('se guarda cuándo aceptó los términos', async () => {
    const telefono = '+573007776655';
    const otp = await api('POST', '/auth/otp', undefined, { telefono });
    await api('POST', '/auth/verificar', undefined, { telefono, codigo: otp.body.codigo_dev, nombre: 'Lu', acepta_terminos: true });
    const { rows } = await pool.query('select acepto_terminos_en from usuarios where telefono = $1', [telefono]);
    assert.ok(rows[0].acepto_terminos_en instanceof Date);
  });
});

describe('Convocatorias y estadísticas', () => {
  let cancha: string;
  const cerca = (u: { id: string }, pos?: string) =>
    pool.query(`update usuarios set ubicacion = st_setsrid(st_makepoint($2, $1), 4326)::geography, posicion = $4 where id = $3`, [BOGOTA.lat, BOGOTA.lng, u.id, pos ?? null]);
  /** Reserva de la app ya pagada, directo en la base (el flujo de pago se prueba arriba). */
  async function reservaConfirmada(jugadorId: string, inicio: string, fin: string, estado = 'confirmada') {
    const { rows } = await pool.query(
      `insert into reservas (cancha_id, jugador_id, origen, estado, horario, precio_lista, precio_total, pagado)
       values ($1, $2, 'app', $5, tstzrange($3, $4), 90000, 90000, 27000) returning id`,
      [cancha, jugadorId, inicio, fin, estado],
    );
    return rows[0].id as string;
  }
  const avisos = async (u: { id: string }, tipo: string) =>
    (await pool.query(`select count(*) as n from notificaciones where usuario_id = $1 and tipo = $2`, [u.id, tipo])).rows[0].n;

  before(async () => {
    const ca = await api('POST', `/complejos/${complejoId}/canchas`, dueno.token, {
      nombre: 'Cancha Convocatorias', tipo: 'F5', precio_hora: 90000,
      horarios: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abre: '08:00', cierra: '00:00' })),
    });
    cancha = ca.body.id;
  });

  test('"me faltan jugadores": avisa cerca, el capitán acepta y se comparten contactos', async () => {
    const capitan = await nuevoUsuario('Capitán');
    const [p1, p2, arquero, lejos] = await Promise.all(['Pipe', 'Santi', 'Arquero', 'Lejos'].map(nuevoUsuario));
    await cerca(p1, 'delantero');
    await cerca(p2);
    await cerca(arquero, 'arquero');
    const reserva = await reservaConfirmada(capitan.id, a(18), a(19));

    const c = await api('POST', `/reservas/${reserva}/convocatoria`, capitan.token, { faltan: 2, posicion: 'delantero', aporte: 9000, mensaje: 'Nivel medio' });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const id = c.body.id;
    assert.equal(await avisos(p1, 'convocatoria'), 1);
    assert.equal(await avisos(p2, 'convocatoria'), 1); // sin posición registrada también le llega
    assert.equal(await avisos(arquero, 'convocatoria'), 0); // buscan delantero
    assert.equal(await avisos(lejos, 'convocatoria'), 0); // sin ubicación
    assert.equal((await api('POST', `/reservas/${reserva}/convocatoria`, capitan.token, { faltan: 1, aporte: 0 })).status, 409);
    assert.equal((await api('POST', `/reservas/${reserva}/convocatoria`, p1.token, { faltan: 1, aporte: 0 })).status, 404);

    const lista = await api('GET', `/convocatorias?lat=${BOGOTA.lat}&lng=${BOGOTA.lng}`, p1.token);
    const vista = lista.body.convocatorias.find((x: { id: string }) => x.id === id);
    assert.ok(vista, 'p1 ve la convocatoria');
    assert.deepEqual([vista.cupos, vista.aporte, vista.aceptados, vista.creador.nombre], [2, 9000, 0, 'Capitán']);
    assert.ok(!(await api('GET', `/convocatorias?lat=${BOGOTA.lat}&lng=${BOGOTA.lng}`, capitan.token)).body.convocatorias.some((x: { id: string }) => x.id === id));

    assert.equal((await api('POST', `/convocatorias/${id}/unirme`, p1.token)).body.estado, 'pendiente');
    assert.equal(await avisos(capitan, 'convocatoria_postulado'), 1);
    assert.equal((await api('POST', `/convocatorias/${id}/unirme`, capitan.token)).status, 409);

    const delCapitan = await api('GET', `/convocatorias/${id}`, capitan.token);
    assert.equal(delCapitan.body.soy_creador, true);
    assert.equal(delCapitan.body.jugadores.length, 1);
    assert.equal(delCapitan.body.jugadores[0].telefono, null); // pendiente: aún no se comparte
    assert.equal(delCapitan.body.jugadores[0].estadisticas.nivel, 'novato');
    assert.equal((await api('GET', `/convocatorias/${id}`, p1.token)).body.contacto, null);

    assert.equal((await api('POST', `/convocatorias/${id}/jugadores/${p1.id}`, p2.token, { accion: 'aceptar' })).status, 403);
    assert.equal((await api('POST', `/convocatorias/${id}/jugadores/${p1.id}`, capitan.token, { accion: 'aceptar' })).status, 200);
    assert.equal(await avisos(p1, 'convocatoria_aceptado'), 1);
    assert.match((await api('GET', `/convocatorias/${id}`, p1.token)).body.contacto, /^\+57/);
    assert.match((await api('GET', `/convocatorias/${id}`, capitan.token)).body.jugadores[0].telefono, /^\+57/);

    await api('POST', `/convocatorias/${id}/unirme`, p2.token);
    await api('POST', `/convocatorias/${id}/jugadores/${p2.id}`, capitan.token, { accion: 'rechazar' });
    assert.equal((await api('POST', `/convocatorias/${id}/unirme`, p2.token)).body.error, 'rechazado');

    const mis = await api('GET', '/me/reservas', capitan.token);
    assert.equal(mis.body.reservas.find((r: { id: string }) => r.id === reserva).convocatoria_id, id);

    // Si el capitán cancela la reserva, la convocatoria se cierra y se avisa a los aceptados.
    assert.equal((await api('POST', `/reservas/${reserva}/cancelar`, capitan.token)).status, 200);
    assert.equal((await api('GET', `/convocatorias/${id}`, capitan.token)).body.estado, 'cerrada');
    assert.equal(await avisos(p1, 'convocatoria_cancelada'), 1);
  });

  test('partido abierto del dueño: se llena con quien se apunte y al cerrarlo se libera la hora', async () => {
    const [x1, x2, x3] = await Promise.all(['Uno', 'Dos', 'Tres'].map(nuevoUsuario));
    await cerca(x1);
    const c = await api('POST', `/dueno/canchas/${cancha}/convocatoria`, dueno.token, { inicio: a(20), cupos: 2, aporte: 9000 });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    assert.ok(c.body.notificados >= 1);
    assert.equal((await api('POST', `/dueno/canchas/${cancha}/convocatoria`, jugador.token, { inicio: a(21), cupos: 2, aporte: 0 })).status, 403);
    // La hora ya no se puede reservar entera, pero la cancha invita a apuntarse suelto.
    const disp = await api('GET', `/canchas/${cancha}/disponibilidad?fecha=${manana}`);
    const franja = disp.body.franjas.find((f: { inicio: string }) => new Date(f.inicio).getTime() === new Date(a(20)).getTime());
    assert.equal(franja.estado, 'partido_abierto');
    assert.deepEqual(franja.partido, { id: c.body.id, aporte: 9000, cupos: 2, aceptados: 0 });

    const id = c.body.id;
    assert.equal((await api('POST', `/convocatorias/${id}/unirme`, x1.token)).body.estado, 'aceptado');
    assert.equal((await api('POST', `/convocatorias/${id}/unirme`, x2.token)).body.estado, 'aceptado');
    assert.equal((await api('GET', `/convocatorias/${id}`, x1.token)).body.estado, 'completa');
    assert.equal((await api('POST', `/convocatorias/${id}/unirme`, x3.token)).status, 409);

    const agenda = await api('GET', `/dueno/complejos/${complejoId}/agenda?fecha=${manana}`, dueno.token);
    const f = agenda.body.canchas.find((x: { id: string }) => x.id === cancha).franjas.find((x: { reserva: unknown }) => x.reserva);
    assert.deepEqual([f.reserva.convocatoria.aceptados, f.reserva.convocatoria.cupos], [2, 2]);

    assert.equal((await api('POST', `/convocatorias/${id}/retirarme`, x2.token)).status, 200);
    assert.equal((await api('GET', `/convocatorias/${id}`, x1.token)).body.estado, 'abierta');

    assert.equal((await api('POST', `/convocatorias/${id}/cerrar`, x1.token)).status, 403);
    assert.equal((await api('POST', `/convocatorias/${id}/cerrar`, dueno.token)).status, 200);
    const libre = await api('GET', `/canchas/${cancha}/disponibilidad?fecha=${manana}`);
    assert.equal(libre.body.franjas.find((f: { inicio: string }) => new Date(f.inicio).getTime() === new Date(a(20)).getTime()).estado, 'libre');
    assert.equal(await avisos(x1, 'convocatoria_cancelada'), 1);
  });

  test('estadísticas: partidos, asistencia, fair play, racha y no llegó', async () => {
    const capi = await nuevoUsuario('Capi');
    const crack = await nuevoUsuario('Crack');
    const dias = (n: number, h: number) => new Date(Date.now() - n * 86_400_000 + h * 3_600_000).toISOString();
    // Capi jugó hace 1 y 8 días (dos semanas seguidas), y faltó hace 15.
    await reservaConfirmada(capi.id, dias(1, -3), dias(1, -2), 'completada');
    const pasada = await reservaConfirmada(capi.id, dias(8, -3), dias(8, -2), 'completada');
    const falta = await reservaConfirmada(capi.id, dias(15, -3), dias(15, -2), 'completada');
    assert.equal((await api('POST', `/dueno/reservas/${falta}/no-llego`, jugador.token)).status, 403);
    assert.equal((await api('POST', `/dueno/reservas/${falta}/no-llego`, dueno.token)).status, 200);

    // Crack se unió al partido de hace 8 días y el capitán le dio 5 estrellas.
    const { rows } = await pool.query(
      `insert into convocatorias (tipo, reserva_id, creador_id, cupos, aporte, estado) values ('equipo', $1, $2, 1, 0, 'completa') returning id`,
      [pasada, capi.id],
    );
    await pool.query(`insert into convocatoria_jugadores (convocatoria_id, jugador_id, estado) values ($1, $2, 'aceptado')`, [rows[0].id, crack.id]);
    // Sin código de llegada no cuenta, y el capitán no puede marcarlo "llegó" a mano.
    assert.equal((await api('GET', '/me', crack.token)).body.estadisticas.partidos, 0);
    assert.equal((await api('POST', `/convocatorias/${rows[0].id}/jugadores/${crack.id}/calificar`, capi.token, { asistio: true })).body.error, 'usa_codigo');
    // (El capitán recibió su código ese día.)
    await pool.query(`update convocatoria_jugadores set asistio = true, llego_en = now() where convocatoria_id = $1`, [rows[0].id]);
    const cal = await api('POST', `/convocatorias/${rows[0].id}/jugadores/${crack.id}/calificar`, capi.token, { estrellas: 5 });
    assert.equal(cal.status, 200, JSON.stringify(cal.body));

    const s = (await api('GET', '/me', capi.token)).body.estadisticas;
    assert.deepEqual([s.partidos, s.ausencias, s.asistencia_pct, s.canchas], [2, 1, 67, 1]);
    assert.ok(s.racha_semanas >= 1);
    // Puntos: 2 jugados × 10 − 1 falta × 20 = 0. Faltar le quitó lo que había ganado.
    assert.equal(s.puntos, 0);
    assert.equal(s.nivel, 'novato');
    assert.equal(s.siguiente_nivel.faltan, 50);
    const c = (await api('GET', '/me', crack.token)).body.estadisticas;
    assert.deepEqual([c.partidos, c.fair_play], [1, 5]);

    // Quien entregó su código no se puede marcar como "no llegó".
    assert.equal((await api('POST', `/convocatorias/${rows[0].id}/jugadores/${crack.id}/calificar`, capi.token, { asistio: false })).body.error, 'ya_llego');
  });

  test('código de llegada: el dueño recibe a cada jugador, se cobra la comisión y hasta pagar no abre otro partido', async () => {
    const [x1, x2, x3] = await Promise.all(['Llega1', 'Llega2', 'Falta3'].map(nuevoUsuario));
    const c = await api('POST', `/dueno/canchas/${cancha}/convocatoria`, dueno.token, { inicio: a(19), cupos: 3, aporte: 8000 });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const id = c.body.id;
    for (const x of [x1, x2, x3]) assert.equal((await api('POST', `/convocatorias/${id}/unirme`, x.token)).body.estado, 'aceptado');
    const codigos = await Promise.all([x1, x2, x3].map(async (x) => (await api('GET', `/convocatorias/${id}`, x.token)).body.mi_codigo as string));
    for (const k of codigos) assert.match(k, /^\d{4}$/);
    assert.equal(new Set(codigos).size, 3);
    // El dueño nunca ve los códigos: se los tiene que dar cada jugador.
    const vista = (await api('GET', `/convocatorias/${id}`, dueno.token)).body;
    assert.equal(JSON.stringify(vista).includes(codigos[0]), false);
    assert.equal(vista.recibir_llegadas, false);
    assert.equal((await api('POST', `/convocatorias/${id}/llegada`, dueno.token, { codigo: codigos[0] })).body.error, 'aun_no');

    // Empieza el partido.
    await pool.query(`update reservas set horario = tstzrange(now() - interval '30 minutes', now() + interval '30 minutes') where id = $1`, [vista.reserva_id]);
    assert.equal((await api('GET', `/convocatorias/${id}`, dueno.token)).body.recibir_llegadas, true);
    assert.equal((await api('POST', `/convocatorias/${id}/llegada`, x1.token, { codigo: codigos[0] })).status, 403);
    const otro = ['0000', '1111', '2222', '3333'].find((k) => !codigos.includes(k))!;
    assert.equal((await api('POST', `/convocatorias/${id}/llegada`, dueno.token, { codigo: otro })).body.error, 'codigo_invalido');
    const ok = await api('POST', `/convocatorias/${id}/llegada`, dueno.token, { codigo: codigos[0] });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual([ok.body.jugador.nombre, ok.body.aporte, ok.body.ya_estaba], ['Llega1', 8000, false]);
    assert.equal((await api('POST', `/convocatorias/${id}/llegada`, dueno.token, { codigo: codigos[0] })).body.ya_estaba, true);
    assert.equal((await api('POST', `/convocatorias/${id}/llegada`, dueno.token, { codigo: codigos[1] })).status, 200);
    assert.equal((await api('POST', `/convocatorias/${id}/jugadores/${x3.id}/calificar`, dueno.token, { asistio: false })).status, 200);
    assert.equal(await avisos(x1, 'llegada_confirmada'), 1);
    assert.equal((await api('GET', '/me', x1.token)).body.estadisticas.partidos, 1);
    const f3 = (await api('GET', '/me', x3.token)).body.estadisticas;
    assert.deepEqual([f3.partidos, f3.ausencias, f3.asistencia_pct], [0, 1, 0]);

    // Mientras se pueden recibir códigos, aún no hay cobro.
    await mantenimiento();
    assert.equal((await api('GET', '/dueno/cobros', dueno.token)).body.pendientes.length, 0);
    // Pasó el tiempo: comisión sobre los 2 que llegaron.
    await pool.query(`update reservas set horario = tstzrange(now() - interval '5 hours', now() - interval '4 hours') where id = $1`, [vista.reserva_id]);
    assert.equal((await api('POST', `/convocatorias/${id}/llegada`, dueno.token, { codigo: codigos[2] })).body.error, 'tarde');
    await mantenimiento();
    await mantenimiento(); // no se cobra dos veces
    const pct = Number((await pool.query(`select comision_pct from complejos where id = $1`, [complejoId])).rows[0].comision_pct);
    const cobros = (await api('GET', '/dueno/cobros', dueno.token)).body;
    assert.equal(cobros.pendientes.length, 1);
    assert.deepEqual([cobros.pendientes[0].asistentes, cobros.pendientes[0].recaudado, cobros.total], [2, 16000, Math.round(16000 * pct / 100)]);
    assert.equal(await avisos(dueno, 'cobro_partido'), 1);

    // Debe: no puede abrir otro partido abierto.
    const bloqueado = await api('POST', `/dueno/canchas/${cancha}/convocatoria`, dueno.token, { inicio: a(21), cupos: 2, aporte: 5000 });
    assert.equal(bloqueado.body.error, 'pago_pendiente', JSON.stringify(bloqueado.body));

    // El admin confirma el pago por Nequi y se desbloquea.
    const lista = (await api('GET', '/admin/cobros', admin.token)).body.cobros;
    const cobro = lista.find((x: { id: string }) => x.id === cobros.pendientes[0].id);
    assert.ok(cobro);
    assert.equal((await api('GET', '/admin/cobros', dueno.token)).status, 403);
    assert.equal((await api('POST', `/admin/cobros/${cobro.id}/pagado`, admin.token, {})).status, 400);
    assert.equal((await api('POST', `/admin/cobros/${cobro.id}/pagado`, admin.token, { ref: 'Nequi M123' })).status, 200);
    assert.equal((await api('POST', `/admin/cobros/${cobro.id}/pagado`, admin.token, { ref: 'otra vez' })).status, 409);
    assert.equal((await api('GET', '/dueno/cobros', dueno.token)).body.historial[0].estado, 'pagado');
    const libre = await api('POST', `/dueno/canchas/${cancha}/convocatoria`, dueno.token, { inicio: a(21), cupos: 2, aporte: 5000 });
    assert.equal(libre.status, 201, JSON.stringify(libre.body));
    await api('POST', `/convocatorias/${libre.body.id}/cerrar`, dueno.token);
  });
});

describe('Lanzamiento gratis (sin cobros)', () => {
  before(() => { config.cobrosActivos = false; });
  after(() => { config.cobrosActivos = true; });

  test('se reserva sin pagar, el dueño ve la reputación y quien falta mucho no puede reservar', async () => {
    const cfg = await api('GET', '/config/app');
    assert.equal(cfg.body.cobros_activos, false);
    const pepe = await nuevoUsuario('Pepe');
    const ca = await api('POST', `/complejos/${complejoId}/canchas`, dueno.token, {
      nombre: 'Cancha Gratis', tipo: 'F5', precio_hora: 100000,
      horarios: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abre: '08:00', cierra: '00:00' })),
    });
    const cancha = ca.body.id as string;

    // Reserva confirmada de una, sin anticipo, y le llega aviso al dueño.
    const r = await api('POST', '/reservas', pepe.token, { cancha_id: cancha, inicio: a(9) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual([r.body.estado, r.body.anticipo, r.body.pagado], ['confirmada', 0, 0]);
    const { rows: av } = await pool.query(`select cuerpo from notificaciones where usuario_id = $1 and tipo = 'reserva_nueva' order by creado_en desc limit 1`, [dueno.id]);
    assert.match(av[0].cuerpo, /Pepe reservó .* Paga en la cancha/);

    // Tope de 3 reservas por jugar.
    for (const h of [10, 11]) assert.equal((await api('POST', '/reservas', pepe.token, { cancha_id: cancha, inicio: a(h) })).status, 201);
    assert.equal((await api('POST', '/reservas', pepe.token, { cancha_id: cancha, inicio: a(12) })).body.error, 'muchas_reservas');
    // Cancelar no cobra nada y libera el cupo.
    const can = await api('POST', `/reservas/${r.body.id}/cancelar`, pepe.token);
    assert.match(can.body.mensaje, /Gracias por avisar/);
    assert.equal((await api('POST', '/reservas', pepe.token, { cancha_id: cancha, inicio: a(12) })).status, 201);

    // El dueño ve la reputación de quien reservó, y el resumen no tiene comisión.
    const ag = await api('GET', `/dueno/complejos/${complejoId}/agenda?fecha=${manana}`, dueno.token);
    const f = ag.body.canchas.flatMap((c: { franjas: { reserva: { cliente: string; reputacion: unknown } | null }[] }) => c.franjas).find((x: { reserva: { cliente: string } | null }) => x.reserva?.cliente === 'Pepe');
    assert.deepEqual(f.reserva.reputacion, { partidos: 0, ausencias: 0, asistencia_pct: null, nivel_nombre: 'Novato', puntos: 0 });
    assert.equal((await api('GET', `/dueno/complejos/${complejoId}/resumen?fecha=${manana}`, dueno.token)).body.comision, 0);

    // Tres faltas en el último mes: no puede reservar por un tiempo.
    await pool.query(`delete from reservas where jugador_id = $1`, [pepe.id]);
    const dias = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    for (const d of [3, 6, 9]) {
      await pool.query(
        `insert into reservas (cancha_id, jugador_id, origen, estado, horario, precio_lista, precio_total, creado_por)
         values ($1, $2, 'app', 'no_show', tstzrange($3, $4), 100000, 100000, $2)`,
        [cancha, pepe.id, dias(d), new Date(Date.parse(dias(d)) + 3_600_000).toISOString()],
      );
    }
    const bloq = await api('POST', '/reservas', pepe.token, { cancha_id: cancha, inicio: a(9) });
    assert.equal(bloq.status, 403);
    assert.match(bloq.body.mensaje, /No llegaste a 3 partidos .* Podrás reservar de nuevo desde el/);
    assert.equal((await api('GET', '/me', pepe.token)).body.estadisticas.puntos, 0);
  });
});
