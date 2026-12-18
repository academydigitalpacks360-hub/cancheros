const env = process.env.NODE_ENV ?? 'development';

if (env === 'production') {
  for (const k of ['DATABASE_URL', 'JWT_SECRET', 'WEBHOOK_SECRET']) {
    if (!process.env[k]) throw new Error(`Falta la variable de entorno ${k}`);
  }
}

export const config = {
  env,
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://canchaya:canchaya@localhost:5432/canchaya',
  jwtSecret: process.env.JWT_SECRET ?? 'solo-para-desarrollo',
  webhookSecret: process.env.WEBHOOK_SECRET ?? 'webhook-solo-para-desarrollo',
  /** Minutos que se guarda una franja mientras el jugador paga. */
  apartadoMin: 10,
  /** Apartados sin pagar que puede tener un jugador a la vez (evita acaparar canchas). */
  maxApartados: 2,
  /** Radio en km para avisar a jugadores de una cancha relámpago. */
  radioRelampagoKm: 5,
  otpMinutos: 5,
  otpMaxIntentos: 5,
};
