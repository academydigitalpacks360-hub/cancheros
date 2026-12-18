import { config } from '../config.js';

/**
 * Envío de SMS y notificaciones push.
 * En desarrollo solo se imprimen en consola. Para producción, reemplaza estas
 * funciones por Twilio / WhatsApp Business (SMS) y Firebase Cloud Messaging (push).
 */
const log = (...a: unknown[]) => {
  if (config.env !== 'test') console.log(...a);
};

export const mensajeria = {
  async sms(telefono: string, texto: string) {
    log(`[SMS → ${telefono}] ${texto}`);
  },
  async push(tokens: string[], titulo: string, cuerpo: string, datos: Record<string, unknown>) {
    log(`[PUSH → ${tokens.length} dispositivos] ${titulo}: ${cuerpo}`, datos);
  },
};
