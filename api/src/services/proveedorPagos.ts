import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

export interface Cobro {
  ref: string;
  /** URL de pago (PSE, tarjeta 3DS…). Null si se aprobó al instante. */
  checkoutUrl: string | null;
  aprobado: boolean;
}

/**
 * Lo que necesita la app de una pasarela de pagos. Para Colombia: Wompi o Mercado Pago
 * (Nequi, PSE, tarjeta). Lo ideal es usar su modo "marketplace / split" para que la
 * comisión de la plataforma y el pago al dueño se separen solos.
 */
export interface ProveedorPagos {
  nombre: string;
  crearCobro(p: { pagoId: string; monto: number; metodo: string; descripcion: string }): Promise<Cobro>;
  reembolsar(p: { ref: string; monto: number }): Promise<{ ref: string }>;
  /** Verifica la firma de un webhook entrante. */
  firmaValida(cuerpo: string, firma: string | undefined): boolean;
}

export const firmar = (cuerpo: string) =>
  createHmac('sha256', config.webhookSecret).update(cuerpo).digest('hex');

/**
 * Pasarela simulada para desarrollo y pruebas.
 * Nequi y tarjeta se aprueban al instante; PSE devuelve un checkout y se confirma
 * después por webhook, como pasa en la vida real.
 */
export const proveedorSimulado: ProveedorPagos = {
  nombre: 'simulado',
  async crearCobro({ pagoId, metodo }) {
    const ref = `SIM-${pagoId}`;
    if (metodo === 'pse') return { ref, checkoutUrl: `https://pagos.simulado.local/checkout/${ref}`, aprobado: false };
    return { ref, checkoutUrl: null, aprobado: true };
  },
  async reembolsar({ ref }) {
    return { ref: `${ref}-R` };
  },
  firmaValida(cuerpo, firma) {
    if (!firma) return false;
    const a = Buffer.from(firmar(cuerpo));
    const b = Buffer.from(firma);
    return a.length === b.length && timingSafeEqual(a, b);
  },
};

export const proveedor: ProveedorPagos = proveedorSimulado;
