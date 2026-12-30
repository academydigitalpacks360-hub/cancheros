import { useEffect, useRef, useState, type ReactNode } from 'react';
import { API_URL, api, type ConfigApp } from './api';

export function Aviso({ texto, tipo = 'error', accion }: { texto: string; tipo?: 'error' | 'info'; accion?: { titulo: string; fn: () => void } }) {
  return (
    <div className={`aviso ${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      <span>{texto}</span>
      {accion && <button onClick={accion.fn}>{accion.titulo}</button>}
    </div>
  );
}

export function Toast({ texto, cerrar }: { texto: string; cerrar: () => void }) {
  useEffect(() => {
    const t = setTimeout(cerrar, 6000);
    return () => clearTimeout(t);
  }, [texto, cerrar]);
  return <div className="toast" role="status">{texto}</div>;
}

/** Ventana modal: se cierra con Escape o tocando fuera. */
export function Dialogo({ titulo, subtitulo, cerrar, children }: { titulo: string; subtitulo?: string; cerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === 'Escape' && cerrar();
    addEventListener('keydown', f);
    ref.current?.querySelector<HTMLElement>('input, button')?.focus();
    return () => removeEventListener('keydown', f);
  }, [cerrar]);
  return (
    <div className="velo" onMouseDown={(e) => e.target === e.currentTarget && cerrar()}>
      <div className="dialogo" role="dialog" aria-modal="true" aria-labelledby="dlg-titulo" ref={ref}>
        <h3 id="dlg-titulo">{titulo}</h3>
        {subtitulo && <p className="apagado" style={{ margin: '4px 0 0' }}>{subtitulo}</p>}
        {children}
        <button className="btn sec ancho" style={{ marginTop: 12 }} onClick={cerrar}>Cerrar</button>
      </div>
    </div>
  );
}

let configCache: Promise<ConfigApp> | null = null;

/** Datos que manda el servidor: soporte y si hay cobros (se cambian sin publicar el panel). */
export function useConfigApp() {
  const [c, setC] = useState<ConfigApp | null>(null);
  useEffect(() => {
    configCache ??= api<ConfigApp>('/config/app');
    configCache.then(setC, () => { configCache = null; });
  }, []);
  return c;
}

/** Pie con los documentos legales y el WhatsApp de soporte. */
export function Pie() {
  const c = useConfigApp();
  return (
    <footer className="pie">
      {c?.soporte_whatsapp && (
        <a className="soporte" href={`https://wa.me/${c.soporte_whatsapp}?text=${encodeURIComponent(c.soporte_mensaje + ' (Panel de complejos)')}`} target="_blank" rel="noopener">
          💬 Soporte por WhatsApp
        </a>
      )}
      <a href={`${API_URL}/legal/terminos`} target="_blank" rel="noopener">Términos y condiciones</a>
      <a href={`${API_URL}/legal/privacidad`} target="_blank" rel="noopener">Política de privacidad</a>
    </footer>
  );
}
