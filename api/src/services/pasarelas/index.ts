import { config } from '../../config.js';
import { crearMercadoPago } from './mercadopago.js';
import { crearSimulada } from './simulada.js';
import type { Pasarela } from './tipos.js';
import { crearWompi } from './wompi.js';

export * from './tipos.js';

function desdeConfig(): Pasarela {
  switch (config.pasarela) {
    case 'mercadopago':
      return crearMercadoPago({
        ...config.mercadopago,
        urlNotificacion: `${config.apiUrlPublica}/webhooks/pagos/mercadopago`,
        urlRetorno: config.urlRetornoPago,
      });
    case 'wompi':
      return crearWompi({ ...config.wompi, urlRetorno: config.urlRetornoPago });
    default:
      return crearSimulada(config.simulado.secreto);
  }
}

let activa = desdeConfig();

/** La pasarela con la que se cobra. Se elige con la variable PASARELA. */
export const pasarela = () => activa;

/** Solo para pruebas: cambia la pasarela activa. */
export const usarPasarela = (p: Pasarela) => {
  activa = p;
};

/** Métodos que el jugador elige en la app. Vacío = los elige en la página de la pasarela. */
export const metodosEnApp = () => (activa.nombre === 'simulado' ? ['nequi', 'pse', 'tarjeta'] : []);
