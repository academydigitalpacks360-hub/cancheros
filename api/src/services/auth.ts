import { createHash, randomInt } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { pool } from '../db.js';
import { AppError } from '../errores.js';
import { mensajeria } from './mensajeria.js';

declare module 'fastify' {
  interface FastifyRequest {
    usuarioId: string;
  }
}

const hash = (telefono: string, codigo: string) =>
  createHash('sha256').update(`${telefono}:${codigo}:${config.jwtSecret}`).digest('hex');

/** Envía un código de 6 dígitos por SMS. En desarrollo y pruebas también lo devuelve. */
export async function solicitarOtp(telefono: string) {
  const recientes = await pool.query(
    `select count(*) as n from otp_codigos where telefono = $1 and creado_en > now() - interval '10 minutes'`,
    [telefono],
  );
  if (recientes.rows[0].n >= 3) {
    throw new AppError(429, 'muchos_intentos', 'Pediste muchos códigos. Espera unos minutos.');
  }
  const codigo = String(randomInt(0, 1_000_000)).padStart(6, '0');
  await pool.query(
    `insert into otp_codigos (telefono, codigo_hash, expira_en) values ($1, $2, now() + make_interval(mins => $3))`,
    [telefono, hash(telefono, codigo), config.otpMinutos],
  );
  await mensajeria.sms(telefono, `Tu código de Cancheros es ${codigo}`);
  return config.env === 'production' && !config.modoPruebas ? {} : { codigo_dev: codigo };
}

/** Verifica el código; crea la cuenta si es la primera vez. Devuelve un token JWT. */
export async function verificarOtp(
  telefono: string,
  codigo: string,
  nombre?: string,
  perfil: { numero?: number; posicion?: string; aceptaTerminos?: boolean } = {},
) {
  const { rows } = await pool.query(
    `select * from otp_codigos where telefono = $1 and not usado and expira_en > now()
      order by creado_en desc limit 1`,
    [telefono],
  );
  const otp = rows[0];
  if (!otp || otp.intentos >= config.otpMaxIntentos) {
    throw new AppError(401, 'codigo_invalido', 'El código venció. Pide uno nuevo.');
  }
  if (otp.codigo_hash !== hash(telefono, codigo)) {
    await pool.query(`update otp_codigos set intentos = intentos + 1 where id = $1`, [otp.id]);
    throw new AppError(401, 'codigo_invalido', 'El código no es correcto.');
  }
  await pool.query(`update otp_codigos set usado = true where id = $1`, [otp.id]);
  const u = await pool.query(
    `insert into usuarios (telefono, nombre) values ($1, coalesce($2, ''))
     on conflict (telefono) do update set nombre = case when usuarios.nombre = '' then excluded.nombre else usuarios.nombre end
     returning id, nombre, telefono, es_admin`,
    [telefono, nombre ?? null],
  );
  // Número y posición del registro: solo se fijan si el jugador aún no los tenía.
  // La aceptación de términos guarda la primera fecha en que se aceptaron.
  await pool.query(
    `update usuarios set numero_camiseta = coalesce(numero_camiseta, $2), posicion = coalesce(posicion, $3),
            acepto_terminos_en = case when $4 then coalesce(acepto_terminos_en, now()) else acepto_terminos_en end
      where id = $1`,
    [u.rows[0].id, perfil.numero ?? null, perfil.posicion ?? null, perfil.aceptaTerminos === true],
  );
  const usuario = u.rows[0];
  return { token: firmarToken(usuario.id), usuario };
}

export const firmarToken = (usuarioId: string) =>
  jwt.sign({}, config.jwtSecret, { subject: usuarioId, expiresIn: '30d' });

/** preHandler de Fastify: exige un token válido. */
export async function autenticar(req: FastifyRequest) {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) throw new AppError(401, 'sin_sesion', 'Inicia sesión para continuar.');
  try {
    const p = jwt.verify(h.slice(7), config.jwtSecret) as jwt.JwtPayload;
    req.usuarioId = String(p.sub);
  } catch {
    throw new AppError(401, 'sesion_invalida', 'Tu sesión venció. Vuelve a entrar.');
  }
}

export async function exigirAdmin(req: FastifyRequest) {
  await autenticar(req);
  const { rows } = await pool.query(`select es_admin from usuarios where id = $1`, [req.usuarioId]);
  if (!rows[0]?.es_admin) throw new AppError(403, 'prohibido', 'Solo para administradores.');
}
