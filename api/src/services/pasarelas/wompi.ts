import { createHash, timingSafeEqual } from 'node:crypto';
import { FirmaInvalida, type Http, type Pasarela, type ResultadoPago } from './tipos.js';

/**
 * Wompi (Bancolombia), con su Web Checkout: armamos un enlace firmado con la "llave de
 * integridad" y el jugador paga ahí (tarjeta, PSE, Nequi, Bancolombia…). El resultado
 * llega como evento firmado con el "secreto de eventos".
 *
 * Las llaves de prueba empiezan por pub_test_ y usan el ambiente sandbox; las de
 * producción, por pub_prod_.
 *
 * Pendiente de verificar en sandbox con llaves reales (se escribió sin acceso a la
 * documentación desde este entorno).
 */
export function crearWompi(o: {
  publicKey: string;
  integritySecret: string;
  eventsSecret: string;
  urlRetorno: string;
  http?: Http;
}): Pasarela {
  const http = o.http ?? fetch;
  const sandbox = o.publicKey.startsWith('pub_test_');
  const API = sandbox ? 'https://sandbox.wompi.co/v1' : 'https://production.wompi.co/v1';
  const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

  const metodoDe = (t?: string) =>
    t === 'CARD' ? 'tarjeta' : t === 'PSE' ? 'pse' : t === 'NEQUI' ? 'nequi' : t?.toLowerCase();

  return {
    nombre: 'wompi',

    async crearCobro({ pagoId, monto, expiraEn }) {
      const centavos = String(monto * 100);
      const vence = expiraEn.toISOString();
      const firma = sha256(`${pagoId}${centavos}COP${vence}${o.integritySecret}`);
      const q = new URLSearchParams({
        'public-key': o.publicKey,
        currency: 'COP',
        'amount-in-cents': centavos,
        reference: pagoId,
        'signature:integrity': firma,
        'redirect-url': o.urlRetorno,
        'expiration-time': vence,
      });
      return { aprobado: false, refPasarela: null, checkoutUrl: `https://checkout.wompi.co/p/?${q}` };
    },

    async procesarWebhook({ body }) {
      const b = body as {
        event?: string;
        data?: Record<string, Record<string, unknown>>;
        signature?: { properties?: string[]; checksum?: string };
        timestamp?: number;
      };
      if (b?.event !== 'transaction.updated') return null;
      const props = b.signature?.properties ?? [];
      const checksum = (b.signature?.checksum ?? '').toLowerCase();
      if (!props.length || !checksum || b.timestamp === undefined) throw new FirmaInvalida();

      // checksum = sha256(valores de las propiedades indicadas + timestamp + secreto de eventos)
      const valor = (ruta: string) =>
        ruta.split('.').reduce<unknown>((acc, k) => (acc as Record<string, unknown> | undefined)?.[k], b.data);
      const esperada = sha256(props.map((p) => String(valor(p) ?? '')).join('') + String(b.timestamp) + o.eventsSecret);
      if (checksum.length !== esperada.length || !timingSafeEqual(Buffer.from(checksum), Buffer.from(esperada))) {
        throw new FirmaInvalida();
      }

      // Confirmamos con la API pública de Wompi en vez de confiar solo en el evento.
      const r = await http(`${API}/transactions/${encodeURIComponent(String(valor('transaction.id')))}`);
      if (!r.ok) throw new Error(`Wompi respondió ${r.status} al consultar la transacción`);
      const t = ((await r.json()) as {
        data: { id: string; status: string; reference: string; amount_in_cents: number; payment_method_type?: string };
      }).data;
      const estado: ResultadoPago['estado'] =
        t.status === 'APPROVED' ? 'aprobado' : ['DECLINED', 'VOIDED', 'ERROR'].includes(t.status) ? 'rechazado' : 'pendiente';
      return { pagoId: t.reference, refPasarela: t.id, estado, monto: t.amount_in_cents / 100, metodo: metodoDe(t.payment_method_type) };
    },

    async reembolsar({ metodo }) {
      // Wompi no ofrece devoluciones generales por API: se piden desde su panel de comercios.
      return { estado: 'manual', motivo: `Wompi: devolver desde el panel de comercios (pago con ${metodo}).` };
    },
  };
}
