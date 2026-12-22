import cors from '@fastify/cors';
import Fastify from 'fastify';
import { ZodError } from 'zod';
import { config } from './config.js';
import { AppError } from './errores.js';
import { rutasAdmin } from './routes/admin.js';
import { rutasDueno } from './routes/dueno.js';
import { rutasJugador } from './routes/jugador.js';
import { rutasPublicas } from './routes/publico.js';

/** Render entrega solo el dominio (cancheros-panel.onrender.com); el navegador manda https://. */
const conProtocolo = (o: string) => (/^https?:\/\//.test(o.trim()) ? o.trim() : `https://${o.trim()}`);

export function crearApp() {
  const app = Fastify({ logger: config.env === 'development' ? { level: 'info' } : config.env !== 'test' });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) return reply.code(err.status).send({ error: err.codigo, mensaje: err.message });
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: 'datos_invalidos',
        mensaje: 'Revisa los datos enviados.',
        detalles: err.issues.map((i) => ({ campo: i.path.join('.'), mensaje: i.message })),
      });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: 'solicitud_invalida', mensaje: (err as Error).message });
    req.log.error(err);
    return reply.code(500).send({ error: 'error_interno', mensaje: 'Algo salió mal. Intenta de nuevo.' });
  });

  // La app móvil no necesita CORS; la versión web de la app y el panel sí.
  app.register(cors, { origin: process.env.CORS_ORIGIN?.split(',').map(conProtocolo) ?? true, methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] });

  app.get('/salud', async () => ({ ok: true }));
  app.register(rutasPublicas);
  app.register(rutasJugador);
  app.register(rutasDueno);
  app.register(rutasAdmin);
  return app;
}
