import { useCallback, useEffect, useState } from 'react';
import { alCerrarSesion, api, mensajeDe, sesion, type Complejo } from './api';
import { Admin } from './Admin';
import { Agenda } from './Agenda';
import { Ajustes } from './Ajustes';
import { Canchas } from './Canchas';
import { CrearComplejo } from './CrearComplejo';
import { Entrar } from './Entrar';
import { Aviso, Toast, Pie } from './ui';

type Vista = 'agenda' | 'canchas' | 'ajustes' | 'admin';
const VISTAS: { id: Vista; nombre: string }[] = [
  { id: 'agenda', nombre: 'Agenda' },
  { id: 'canchas', nombre: 'Canchas y horarios' },
  { id: 'ajustes', nombre: 'Ajustes' },
];
const ADMIN = { id: 'admin' as Vista, nombre: 'Administración' };

const vistaInicial = (): Vista => {
  const h = location.hash.slice(1);
  return [...VISTAS, ADMIN].some((v) => v.id === h) ? (h as Vista) : 'agenda';
};

export default function App() {
  const [token, setToken] = useState(sesion.leer());
  const salir = useCallback(() => {
    sesion.borrar();
    setToken(null);
  }, []);
  useEffect(() => alCerrarSesion(salir), [salir]);

  if (!token) return <Entrar alEntrar={(t) => { sesion.guardar(t); setToken(t); }} />;
  return <Panel salir={salir} />;
}

function Panel({ salir }: { salir: () => void }) {
  const [complejos, setComplejos] = useState<Complejo[] | null>(null);
  const [actual, setActual] = useState<string | null>(null);
  const [vista, setVista] = useState<Vista>(vistaInicial);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [creando, setCreando] = useState(false);
  const [esAdmin, setEsAdmin] = useState(false);

  const cargar = useCallback(async (elegir?: string) => {
    setError(null);
    try {
      const [r, me] = await Promise.all([
        api<{ complejos: Complejo[] }>('/dueno/complejos'),
        api<{ es_admin: boolean }>('/me'),
      ]);
      setEsAdmin(me.es_admin);
      setComplejos(r.complejos);
      setActual((a) => elegir ?? (a && r.complejos.some((c) => c.id === a) ? a : (r.complejos[0]?.id ?? null)));
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    const f = () => setVista(vistaInicial());
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);

  const complejo = complejos?.find((c) => c.id === actual) ?? null;
  const irA = (v: Vista) => {
    setVista(v);
    history.replaceState(null, '', `#${v}`);
  };

  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="marca">
            <img src="/favicon.svg" alt="" width={34} height={34} />
            Cancheros
          </div>
          {complejos && complejos.length > 0 && !creando && (
            <select aria-label="Complejo" value={actual ?? ''} onChange={(e) => e.target.value === '+' ? setCreando(true) : setActual(e.target.value)}>
              {complejos.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              <option value="+">+ Agregar otro complejo</option>
            </select>
          )}
          <button className="salir" onClick={salir}>Cerrar sesión</button>
        </div>
        {(complejo || esAdmin) && !creando && (
          <nav className="pestanas" role="tablist">
            {[...(complejo ? VISTAS : []), ...(esAdmin ? [ADMIN] : [])].map((v) => (
              <button key={v.id} role="tab" aria-selected={vista === v.id || (v.id === 'admin' && !complejo)} onClick={() => irA(v.id)}>{v.nombre}</button>
            ))}
          </nav>
        )}
      </header>
      <main>
        {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', fn: () => cargar() }} />}
        {!complejos ? (
          !error && <p className="apagado">Cargando…</p>
        ) : esAdmin && (vista === 'admin' || (!complejo && !creando)) ? (
          <Admin avisar={setToast} alCambiar={() => cargar()} />
        ) : complejos.length === 0 || creando ? (
          <CrearComplejo
            primero={complejos.length === 0}
            cancelar={complejos.length ? () => setCreando(false) : undefined}
            listo={(id) => { setCreando(false); void cargar(id); irA('canchas'); setToast('Complejo creado. Ahora agrega tus canchas.'); }}
          />
        ) : complejo && (
          <>
            {!complejo.aprobado && (
              <Aviso tipo="info" texto="Tu complejo está en revisión. Mientras tanto puedes configurar canchas y horarios; los jugadores lo verán cuando lo aprobemos." />
            )}
            {vista === 'agenda' && <Agenda complejo={complejo} avisar={setToast} irACanchas={() => irA('canchas')} />}
            {vista === 'canchas' && <Canchas complejo={complejo} avisar={setToast} />}
            {vista === 'ajustes' && <Ajustes key={complejo.id} complejo={complejo} avisar={setToast} alGuardar={() => cargar()} />}
          </>
        )}
      </main>
      <Pie />
      {toast && <Toast texto={toast} cerrar={() => setToast(null)} />}
    </>
  );
}
