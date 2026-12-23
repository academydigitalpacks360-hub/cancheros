import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { api, urlApi, type ConfigApp } from './api';

let cache: ConfigApp | null = null;

/** Datos de soporte y legales que manda el servidor (se cambian sin publicar la app). */
export function useConfigApp() {
  const [c, setC] = useState<ConfigApp | null>(cache);
  useEffect(() => {
    if (cache) return;
    api<ConfigApp>('/config/app')
      .then((x) => { cache = x; setC(x); })
      .catch(() => {});
  }, []);
  return c;
}

/** Abre los términos o la política de privacidad dentro de la app. */
export function abrirLegal(doc: 'terminos' | 'privacidad') {
  return WebBrowser.openBrowserAsync(urlApi(`/legal/${doc}`)).catch(() => Linking.openURL(urlApi(`/legal/${doc}`)));
}

/** Abre WhatsApp con el número de soporte y un mensaje listo. */
export function abrirSoporte(c: ConfigApp, detalle?: string) {
  if (!c.soporte_whatsapp) return;
  const texto = encodeURIComponent(detalle ? `${c.soporte_mensaje} ${detalle}` : c.soporte_mensaje);
  return Linking.openURL(`https://wa.me/${c.soporte_whatsapp}?text=${texto}`);
}
