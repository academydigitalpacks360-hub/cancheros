import { config } from '../config.js';
import { pool } from '../db.js';

/**
 * Envío de SMS y notificaciones push.
 * Push: por el servicio de Expo (exp.host), que las entrega por Firebase en Android y por Apple en iPhone.
 * Los celulares registran su "ExponentPushToken[...]" en /me/dispositivos.
 * SMS: en desarrollo solo se imprime en consola; para producción, conectar Twilio o un proveedor local.
 */
const log = (...a: unknown[]) => {
  if (config.env !== 'test') console.log(...a);
};

const EXPO_PUSH = 'https://exp.host/--/api/v2/push/send';

interface Ticket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

export const mensajeria = {
  async sms(telefono: string, texto: string) {
    log(`[SMS → ${telefono}] ${texto}`);
  },

  async push(tokens: string[], titulo: string, cuerpo: string, datos: Record<string, unknown>) {
    const destinos = tokens.filter((t) => /^Expo(nent)?PushToken\[/.test(t));
    if (!destinos.length || config.env === 'test') {
      log(`[PUSH → ${tokens.length} dispositivos] ${titulo}: ${cuerpo}`);
      return;
    }
    const mensajes = destinos.map((to) => ({ to, title: titulo, body: cuerpo, data: datos, sound: 'default', channelId: 'default', priority: 'high' }));
    // Expo acepta hasta 100 mensajes por pedido.
    for (let i = 0; i < mensajes.length; i += 100) {
      const lote = mensajes.slice(i, i + 100);
      try {
        const r = await fetch(EXPO_PUSH, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify(lote),
          signal: AbortSignal.timeout(10_000),
        });
        const { data } = (await r.json().catch(() => ({ data: [] }))) as { data?: Ticket[] };
        // Celulares que desinstalaron la app o quitaron el permiso: se borran para no insistir.
        const muertos = (data ?? []).flatMap((t, k) => (t.details?.error === 'DeviceNotRegistered' ? [lote[k].to] : []));
        if (muertos.length) await pool.query(`delete from dispositivos where token = any($1)`, [muertos]);
        if (!r.ok) log(`[PUSH] Expo respondió ${r.status}`);
      } catch (e) {
        log('[PUSH] no se pudo enviar', e);
      }
    }
  },
};
