import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { api } from './api';

/** Si el usuario no da permiso, buscamos alrededor de este punto (norte de Bogotá). */
const POR_DEFECTO = { lat: 4.69, lng: -74.055 };

export interface Ubicacion {
  lat: number;
  lng: number;
  real: boolean;
}

let cache: Ubicacion | null = null;

export function useUbicacion() {
  const [u, setU] = useState<Ubicacion | null>(cache);

  useEffect(() => {
    if (cache) return;
    let vivo = true;
    (async () => {
      let res: Ubicacion = { ...POR_DEFECTO, real: false };
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const p = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
          if (p) res = { lat: p.coords.latitude, lng: p.coords.longitude, real: true };
        }
      } catch {
        // sin GPS o sin permiso: seguimos con el punto por defecto
      }
      cache = res;
      if (vivo) setU(res);
      // Se guarda para avisarle de canchas relámpago cercanas.
      if (res.real) api('/me/ubicacion', { method: 'PUT', body: { lat: res.lat, lng: res.lng } }).catch(() => {});
    })();
    return () => {
      vivo = false;
    };
  }, []);

  return u;
}
