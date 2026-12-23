import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { preferencia } from './preferencias';

/** La misma app sirve para jugar o para administrar un complejo. */
export type Modo = 'jugador' | 'dueno';

const CLAVE = 'cancheros.modo';

const Contexto = createContext<{ modo: Modo; listo: boolean; cambiar: (m: Modo) => void } | null>(null);

export function ProveedorModo({ children }: { children: ReactNode }) {
  const [modo, setModo] = useState<Modo>('jugador');
  const [listo, setListo] = useState(false);

  useEffect(() => {
    preferencia.leer(CLAVE).then((v) => {
      if (v === 'dueno') setModo('dueno');
      setListo(true);
    });
  }, []);

  const cambiar = (m: Modo) => {
    setModo(m);
    void preferencia.guardar(CLAVE, m);
  };

  return <Contexto.Provider value={{ modo, listo, cambiar }}>{children}</Contexto.Provider>;
}

export function useModo() {
  const c = useContext(Contexto);
  if (!c) throw new Error('useModo debe usarse dentro de ProveedorModo');
  return c;
}
