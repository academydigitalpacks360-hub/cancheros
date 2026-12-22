import { createHmac, timingSafeEqual } from 'node:crypto';
import { FirmaInvalida, encabezado, type Http, type Pasarela, type ResultadoPago } from './tipos.js';

/**
 * Mercado Pago, con Checkout Pro: creamos una "preferencia" y el jugador paga en la página
 * de Mercado Pago (tarjeta, PSE, Nequi, saldo en cuenta…). El resultado llega por webhook.
 *
 * Pendiente de verificar en sandbox con llaves reales: nombres exactos de campos y la
 * forma del webhook (se escribió sin acceso a la documentación desde este entorno).
 */
export function crearMercadoPago(o: {
  accessToken: string;
  webhookSecret: string;
  urlNotificacion: string;
  urlRetorno: string;
  http?: Http;
}): Pasarela {
  const http = o.http ?? fetch;
  const BASE = 'https://api.mercadopago.com';

  async function llamar<T>(metodo: string, ruta: string, cuerpo?: unknown, extra: Record<string, string> = {}): Promise<T> {
    const r = await http(`${BASE}${ruta}`, {
      method: metodo,
      headers: { authorization: `Bearer ${o.accessToken}`, 'content-type': 'application/json', ...extra },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    if (!r.ok) throw new Error(`Mercado Pago respondió ${r.status} en ${metodo} ${ruta}: ${await r.text()}`);
    return (await r.json()) as T;
  }

  const metodoDe = (p: { payment_type_id?: string; payment_method_id?: string }) => {
    if (p.payment_method_id === 'pse') return 'pse';
    if (p.payment_method_id === 'nequi') return 'nequi';
    if (p.payment_type_id === 'credit_card' || p.payment_type_id === 'debit_card') return 'tarjeta';
    return p.payment_method_id ?? p.payment_type_id;
  };

  return {
    nombre: 'mercadopago',

    async crearCobro({ pagoId, monto, descripcion, expiraEn }) {
      const pref = await llamar<{ id: string; init_point: string }>('POST', '/checkout/preferences', {
        items: [{ id: pagoId, title: descripcion, quantity: 1, unit_price: monto, currency_id: 'COP' }],
        external_reference: pagoId,
        notification_url: o.urlNotificacion,
        back_urls: { success: o.urlRetorno, pending: o.urlRetorno, failure: o.urlRetorno },
        auto_return: 'approved',
        // El checkout vence con el apartado: no se puede pagar una franja que ya se liberó.
        expires: true,
        expiration_date_to: expiraEn.toISOString(),
        statement_descriptor: 'CANCHEROS',
      });
      return { aprobado: false, refPasarela: null, checkoutUrl: pref.init_point };
    },

    async procesarWebhook({ headers, query, body }) {
      const b = (body ?? {}) as { type?: string; data?: { id?: string | number } };
      const tipo = b.type ?? (query.type as string | undefined) ?? (query.topic as string | undefined);
      const dataId = String((query['data.id'] as string | undefined) ?? b.data?.id ?? '');
      if (tipo !== 'payment' || !dataId) return null;

      // x-signature: "ts=1704908010,v1=<hmac>". Se firma "id:<data.id>;request-id:<x-request-id>;ts:<ts>;"
      const partes = Object.fromEntries(
        (encabezado(headers, 'x-signature') ?? '').split(',').map((p) => p.trim().split('=', 2) as [string, string]),
      );
      const requestId = encabezado(headers, 'x-request-id') ?? '';
      if (!partes.ts || !partes.v1) throw new FirmaInvalida();
      const id = /^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId;
      const manifiesto = `id:${id};request-id:${requestId};ts:${partes.ts};`;
      const esperada = createHmac('sha256', o.webhookSecret).update(manifiesto).digest('hex');
      if (partes.v1.length !== esperada.length || !timingSafeEqual(Buffer.from(partes.v1), Buffer.from(esperada))) {
        throw new FirmaInvalida();
      }

      // El aviso solo trae el id: el estado real se consulta a Mercado Pago (no se confía en el cuerpo).
      const p = await llamar<{
        id: number;
        status: string;
        external_reference: string | null;
        transaction_amount: number;
        payment_type_id?: string;
        payment_method_id?: string;
      }>('GET', `/v1/payments/${encodeURIComponent(dataId)}`);
      if (!p.external_reference) return null;
      const estado: ResultadoPago['estado'] =
        p.status === 'approved' ? 'aprobado' : ['rejected', 'cancelled'].includes(p.status) ? 'rechazado' : 'pendiente';
      return { pagoId: p.external_reference, refPasarela: String(p.id), estado, monto: p.transaction_amount, metodo: metodoDe(p) };
    },

    async reembolsar({ pagoId, refPasarela, monto }) {
      const r = await llamar<{ id: number }>(
        'POST',
        `/v1/payments/${encodeURIComponent(refPasarela)}/refunds`,
        { amount: monto },
        // Si reintentamos la misma devolución, Mercado Pago no la hace dos veces.
        { 'x-idempotency-key': `reembolso-${pagoId}` },
      );
      return { estado: 'hecho', ref: `MP-R-${r.id}` };
    },
  };
}
