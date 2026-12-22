import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';
import { alCerrarSesion, fijarToken } from './api';

const CLAVE = 'cancheros.token';

// En el celular el token va al llavero seguro; en la web, a localStorage.
const almacen = {
  leer: () => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.getItem(CLAVE) ?? null) : SecureStore.getItemAsync(CLAVE)),
  guardar: (v: string) => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.setItem(CLAVE, v)) : SecureStore.setItemAsync(CLAVE, v)),
  borrar: () => (Platform.OS === 'web' ? Promise.resolve(globalThis.localStorage?.removeItem(CLAVE)) : SecureStore.deleteItemAsync(CLAVE)),
};

interface Sesion {
  listo: boolean;
  token: string | null;
  entrar: (token: string) => Promise<void>;
  salir: () => Promise<void>;
}

const Contexto = createContext<Sesion | null>(null);

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    almacen
      .leer()
      .then((t) => {
        fijarToken(t);
        setToken(t);
      })
      .catch(() => {})
      .finally(() => setListo(true));
  }, []);

  const salir = async () => {
    fijarToken(null);
    setToken(null);
    await almacen.borrar().catch(() => {});
  };

  useEffect(() => alCerrarSesion(() => void salir()), []);

  const entrar = async (t: string) => {
    fijarToken(t);
    setToken(t);
    await almacen.guardar(t).catch(() => {});
  };

  return <Contexto.Provider value={{ listo, token, entrar, salir }}>{children}</Contexto.Provider>;
}

export function useSesion() {
  const s = useContext(Contexto);
  if (!s) throw new Error('useSesion debe usarse dentro de ProveedorSesion');
  return s;
}
