const env = process.env.NODE_ENV ?? 'development';
const e = (k: string) => process.env[k] ?? '';

/**
 * Modo pruebas: para una versión publicada que usan solo los testers. Muestra el código
 * de entrada en pantalla (sin SMS) y permite la pasarela simulada. NUNCA en el lanzamiento:
 * con él, cualquiera puede entrar con cualquier número.
 */
const modoPruebas = process.env.MODO_PRUEBAS === '1';

/**
 * Cobros: con COBROS_ACTIVOS=1 el jugador paga un anticipo en la app y Cancheros cobra comisión.
 * Sin ella (lanzamiento gratis) se reserva sin pagar en la app, todo se paga en la cancha y no
 * hay comisiones. Todo el código de pagos sigue ahí para activarlo cuando se quiera.
 */
const cobrosActivos = process.env.COBROS_ACTIVOS === '1';

/** Pasarela activa: simulado | mercadopago | wompi. */
const pasarela = (process.env.PASARELA ?? 'simulado') as 'simulado' | 'mercadopago' | 'wompi';

const requeridas: Record<string, string[]> = {
  simulado: [],
  mercadopago: ['MP_ACCESS_TOKEN', 'MP_WEBHOOK_SECRET', 'API_URL_PUBLICA', 'URL_RETORNO_PAGO'],
  wompi: ['WOMPI_PUBLIC_KEY', 'WOMPI_INTEGRITY_SECRET', 'WOMPI_EVENTS_SECRET', 'URL_RETORNO_PAGO'],
};
if (!(pasarela in requeridas)) throw new Error(`PASARELA desconocida: ${pasarela}`);

if (env === 'production') {
  if (cobrosActivos && pasarela === 'simulado' && !modoPruebas) throw new Error('En producción hay que elegir una pasarela real (PASARELA=mercadopago o wompi)');
  for (const k of ['DATABASE_URL', 'JWT_SECRET', ...(cobrosActivos ? requeridas[pasarela] : [])]) {
    if (!process.env[k]) throw new Error(`Falta la variable de entorno ${k}`);
  }
}

export const config = {
  env,
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://canchaya:canchaya@localhost:5432/canchaya',
  modoPruebas,
  jwtSecret: process.env.JWT_SECRET ?? 'solo-para-desarrollo',
  pasarela,
  /** URL pública de esta API (la pasarela le manda los avisos de pago). */
  apiUrlPublica: e('API_URL_PUBLICA') || `http://localhost:${process.env.PORT ?? 3000}`,
  /** Adónde vuelve el jugador cuando termina de pagar en la pasarela. */
  urlRetornoPago: e('URL_RETORNO_PAGO') || 'cancheros://pago',
  simulado: { secreto: process.env.WEBHOOK_SECRET ?? 'webhook-solo-para-desarrollo' },
  mercadopago: { accessToken: e('MP_ACCESS_TOKEN'), webhookSecret: e('MP_WEBHOOK_SECRET') },
  wompi: {
    publicKey: e('WOMPI_PUBLIC_KEY'),
    integritySecret: e('WOMPI_INTEGRITY_SECRET'),
    eventsSecret: e('WOMPI_EVENTS_SECRET'),
  },
  /** Soporte y datos legales. Se cambian en Render sin volver a publicar la app. */
  soporte: {
    /** WhatsApp de soporte con indicativo, solo números: 573001234567. */
    whatsapp: e('SOPORTE_WHATSAPP').replace(/\D/g, ''),
    email: e('CONTACTO_EMAIL'),
  },
  operador: {
    /** Razón social o nombre de quien opera Cancheros, y su NIT o cédula. */
    nombre: e('OPERADOR_NOMBRE') || 'Cancheros',
    nit: e('OPERADOR_NIT'),
    ciudad: e('OPERADOR_CIUDAD') || 'Bogotá, Colombia',
  },
  /** Minutos que se guarda una franja mientras el jugador paga. */
  apartadoMin: 10,
  /** Apartados sin pagar que puede tener un jugador a la vez (evita acaparar canchas). */
  maxApartados: 2,
  /** Radio en km para avisar a jugadores de una cancha relámpago. */
  radioRelampagoKm: 5,
  /** Radio en km para avisar de convocatorias (faltan jugadores / partido abierto). */
  radioConvocatoriaKm: 10,
  /** false = lanzamiento gratis: reservas sin pago en la app y sin comisiones. Se puede cambiar en pruebas. */
  cobrosActivos,
  /** Sin cobros: cuántas reservas futuras puede tener un jugador a la vez (evita acaparar). */
  maxReservasGratis: 3,
  /** Sin cobros: con tantas inasistencias en los últimos días, no puede reservar por un tiempo. */
  ausencias: { max: 3, dias: 30 },
  /** A dónde paga el dueño la comisión de los partidos abiertos (lo confirma un administrador). */
  cobro: {
    nequi: (process.env.COBRO_NEQUI ?? '').replace(/\D/g, ''),
    titular: process.env.COBRO_TITULAR ?? '',
  },
  otpMinutos: 5,
  otpMaxIntentos: 5,
};
