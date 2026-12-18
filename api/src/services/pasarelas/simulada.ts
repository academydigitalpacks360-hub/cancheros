import { createHmac, timingSafeEqual } from 'node:crypto';
import { FirmaInvalida, encabezado, type Pasarela } from './tipos.js';

/**
 * Pasarela simulada para desarrollo y pruebas. Nequi y tarjeta se aprueban al instante;
 * PSE devuelve un checkout y se confirma después por webhook firmado con HMAC, como en
 * la vida real. Nunca se usa en producción.
 */
export function crearSimulada(secreto: string): Pasarela {
  const firmar = (cuerpo: string) => createHmac('sha256', secreto).update(cuerpo).digest('hex');
  return {
    nombre: 'simulado',
    async crearCobro({ pagoId, metodo }) {
      const ref = `SIM-${pagoId}`;
      if (metodo === 'pse') return { aprobado: false, refPasarela: null, checkoutUrl: `https://pagos.simulado.local/checkout/${pagoId}` };
      return { aprobado: true, refPasarela: ref, checkoutUrl: null };
    },
    async procesarWebhook({ headers, body }) {
      const firma = encabezado(headers, 'x-firma') ?? '';
      const esperada = firmar(JSON.stringify(body));
      if (firma.length !== esperada.length || !timingSafeEqual(Buffer.from(firma), Buffer.from(esperada))) throw new FirmaInvalida();
      const b = body as { pago_id: string; estado: 'aprobado' | 'rechazado'; monto: number };
      return { pagoId: b.pago_id, refPasarela: `SIM-${b.pago_id}`, estado: b.estado, monto: b.monto };
    },
    async reembolsar({ refPasarela }) {
      return { estado: 'hecho', ref: `${refPasarela}-R` };
    },
  };
}

/** Firma un cuerpo como lo haría la pasarela simulada (para pruebas). */
export const firmarSimulada = (secreto: string, cuerpo: unknown) =>
  createHmac('sha256', secreto).update(JSON.stringify(cuerpo)).digest('hex');
