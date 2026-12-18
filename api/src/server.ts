import { crearApp } from './app.js';
import { config } from './config.js';
import { enviarPendientes } from './services/notificaciones.js';
import { mantenimiento } from './services/reservas.js';

const app = crearApp();

// Tareas de fondo. Con varias instancias, muévelas a un solo worker o a pg_cron.
setInterval(() => mantenimiento().catch((e) => app.log.error(e)), 30_000);
setInterval(() => enviarPendientes().catch((e) => app.log.error(e)), 5_000);

if (config.modoPruebas) app.log.warn('MODO_PRUEBAS activo: el código de entrada se muestra en pantalla. No usar en el lanzamiento.');

app.listen({ port: config.port, host: '0.0.0.0' }).catch((e) => {
  app.log.error(e);
  process.exit(1);
});
