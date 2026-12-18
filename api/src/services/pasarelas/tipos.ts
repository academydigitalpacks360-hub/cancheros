/**
 * Lo que la app necesita de una pasarela de pagos. Cada pasarela (Mercado Pago, Wompi,
 * la simulada) implementa esta interfaz; el resto del código no sabe cuál está activa.
 */
export interface Pasarela {
  nombre: string;

  /**
   * Crea el cobro de un pago. `pagoId` es nuestra referencia: la pasarela nos la devuelve
   * en el webhook. Si el pago se aprueba al instante, `aprobado` es true; si no, el jugador
   * termina de pagar en `checkoutUrl` y la confirmación llega por webhook.
   */
  crearCobro(p: {
    pagoId: string;
    monto: number;
    descripcion: string;
    metodo: string;
    expiraEn: Date;
  }): Promise<{ aprobado: boolean; refPasarela: string | null; checkoutUrl: string | null }>;

  /**
   * Verifica la firma de un webhook y lo traduce. Devuelve null si el aviso no es de un
   * pago (otros tipos de evento) y lanza FirmaInvalida si la firma no cuadra.
   */
  procesarWebhook(req: Webhook): Promise<ResultadoPago | null>;

  /**
   * Devuelve el dinero de un pago aprobado. 'manual' significa que esta pasarela no lo
   * permite por API para ese medio de pago y hay que hacerlo desde su panel.
   */
  reembolsar(p: { pagoId: string; refPasarela: string; monto: number; metodo: string }): Promise<
    { estado: 'hecho'; ref: string } | { estado: 'manual'; motivo: string }
  >;
}

export interface Webhook {
  headers: Record<string, string | string[] | undefined>;
  query: Record<string, unknown>;
  body: unknown;
}

export interface ResultadoPago {
  pagoId: string;
  refPasarela: string;
  estado: 'aprobado' | 'rechazado' | 'pendiente';
  /** Monto que la pasarela dice haber cobrado, en pesos. */
  monto: number;
  /** Medio con que pagó de verdad (nequi, pse, tarjeta…), si la pasarela lo dice. */
  metodo?: string;
}

export class FirmaInvalida extends Error {
  constructor() {
    super('Firma del webhook inválida');
  }
}

/** fetch inyectable, para probar las pasarelas sin red. */
export type Http = typeof fetch;

export const encabezado = (h: Webhook['headers'], nombre: string) => {
  const v = h[nombre.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
};
