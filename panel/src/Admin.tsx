import { useCallback, useEffect, useState } from 'react';
import { api, mensajeDe } from './api';
import { pesos } from './formato';
import { Aviso } from './ui';

interface ComplejoAdmin {
  id: string;
  nombre: string;
  ciudad: string;
  direccion: string;
  aprobado: boolean;
  dueno: string | null;
  telefono: string;
}

interface Reembolso {
  id: string;
  monto: number;
  metodo: string;
  proveedor: string;
  proveedor_ref: string | null;
  nota: string | null;
  reserva: string;
  jugador: string | null;
  telefono: string | null;
}

interface CobroAdmin {
  id: string;
  asistentes: number;
  aporte: number;
  recaudado: number;
  comision_pct: number;
  valor: number;
  complejo: string;
  dueno: string | null;
  telefono: string;
  inicio: string;
}

/** Solo para administradores de la plataforma: aprobar complejos, confirmar comisiones y cerrar devoluciones manuales. */
export function Admin({ avisar, alCambiar }: { avisar: (t: string) => void; alCambiar: () => void }) {
  const [complejos, setComplejos] = useState<ComplejoAdmin[] | null>(null);
  const [reembolsos, setReembolsos] = useState<Reembolso[] | null>(null);
  const [cobros, setCobros] = useState<CobroAdmin[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [refs, setRefs] = useState<Record<string, string>>({});

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const [c, r, k] = await Promise.all([
        api<{ complejos: ComplejoAdmin[] }>('/admin/complejos'),
        api<{ reembolsos: Reembolso[] }>('/admin/reembolsos'),
        api<{ cobros: CobroAdmin[] }>('/admin/cobros'),
      ]);
      setComplejos(c.complejos);
      setReembolsos(r.reembolsos);
      setCobros(k.cobros);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  async function aprobar(c: ComplejoAdmin) {
    setOcupado(c.id);
    try {
      await api(`/admin/complejos/${c.id}/aprobar`, { method: 'POST' });
      avisar(`Aprobaste "${c.nombre}". Ya aparece en la app.`);
      await cargar();
      alCambiar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  async function cobro(k: CobroAdmin, accion: 'pagado' | 'exonerar') {
    if (accion === 'exonerar' && !window.confirm(`¿Perdonar el cobro de ${pesos(k.valor)} a ${k.complejo}?`)) return;
    setOcupado(k.id);
    try {
      await api(`/admin/cobros/${k.id}/${accion}`, { method: 'POST', body: accion === 'pagado' ? { ref: (refs[k.id] ?? '').trim() } : {} });
      avisar(accion === 'pagado' ? `Registraste el pago de ${k.complejo}. Ya puede abrir partidos abiertos.` : `Perdonaste el cobro de ${k.complejo}.`);
      await cargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  async function devuelto(r: Reembolso) {
    setOcupado(r.id);
    try {
      await api(`/admin/reembolsos/${r.id}/hecho`, { method: 'POST', body: { ref: (refs[r.id] ?? '').trim() } });
      avisar(`Registraste la devolución de ${pesos(r.monto)}.`);
      await cargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(null);
    }
  }

  const pendientes = complejos?.filter((c) => !c.aprobado) ?? [];
  const aprobados = complejos?.filter((c) => c.aprobado) ?? [];

  return (
    <div style={{ maxWidth: 900 }}>
      <div className="cab"><h2>Administración</h2></div>
      {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', fn: () => cargar() }} />}
      {!complejos ? (
        !error && <p className="apagado">Cargando…</p>
      ) : (
        <>
          <div className="tarjeta">
            <h3 style={{ fontSize: 24, marginBottom: 4 }}>Complejos por aprobar</h3>
            <p className="apagado peq" style={{ marginTop: 0 }}>Revisa que el complejo exista y que el teléfono sea del dueño antes de aprobarlo.</p>
            {pendientes.length === 0 && <p className="apagado">No hay complejos esperando aprobación.</p>}
            {pendientes.map((c) => (
              <div key={c.id} className="datos">
                <div><strong>{c.nombre}</strong><span>{c.ciudad}</span></div>
                <div><span>Dirección</span><span>{c.direccion}</span></div>
                <div><span>Dueño</span><span>{c.dueno ?? 'Sin nombre'} · {c.telefono}</span></div>
                <div>
                  <span />
                  <button className="btn verde" disabled={ocupado === c.id} onClick={() => aprobar(c)}>
                    {ocupado === c.id ? 'Aprobando…' : 'Aprobar'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="tarjeta" style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: 24, marginBottom: 4 }}>Comisiones de partidos abiertos por cobrar</h3>
            <p className="apagado peq" style={{ marginTop: 0 }}>
              El dueño te paga por Nequi. Cuando veas el dinero, anota la referencia y toca "Ya pagó": se le desbloquean los partidos abiertos.
            </p>
            {cobros?.length === 0 && <p className="apagado">No hay comisiones pendientes.</p>}
            {cobros?.map((k) => (
              <div key={k.id} className="datos">
                <div><strong>{pesos(k.valor)}</strong><span>{k.complejo}</span></div>
                <div><span>Dueño</span><span>{k.dueno ?? 'Sin nombre'} · {k.telefono}</span></div>
                <div><span>Partido</span><span>{new Date(k.inicio).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })} · llegaron {k.asistentes} × {pesos(k.aporte)} = {pesos(k.recaudado)} · {Number(k.comision_pct)} %</span></div>
                <div>
                  <input
                    aria-label="Referencia del pago por Nequi"
                    placeholder="Referencia del Nequi"
                    value={refs[k.id] ?? ''}
                    onChange={(e) => setRefs({ ...refs, [k.id]: e.target.value })}
                    style={{ margin: 0 }}
                  />
                  <button className="btn verde" style={{ whiteSpace: 'nowrap' }} disabled={ocupado === k.id || !(refs[k.id] ?? '').trim()} onClick={() => cobro(k, 'pagado')}>
                    Ya pagó
                  </button>
                  <button className="btn sec" style={{ whiteSpace: 'nowrap' }} disabled={ocupado === k.id} onClick={() => cobro(k, 'exonerar')}>
                    Perdonar
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="tarjeta" style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: 24, marginBottom: 4 }}>Devoluciones pendientes</h3>
            <p className="apagado peq" style={{ marginTop: 0 }}>
              Pagos que la pasarela no devolvió sola. Haz la devolución en el panel de la pasarela y anota aquí su número.
            </p>
            {reembolsos?.length === 0 && <p className="apagado">No hay devoluciones pendientes.</p>}
            {reembolsos?.map((r) => (
              <div key={r.id} className="datos">
                <div><strong>{pesos(r.monto)}</strong><span>{r.proveedor} · {r.metodo}</span></div>
                <div><span>Jugador</span><span>{r.jugador ?? 'Sin nombre'} · {r.telefono ?? ''}</span></div>
                <div><span>Reserva</span><span>{r.reserva}{r.proveedor_ref ? ` · pago ${r.proveedor_ref}` : ''}</span></div>
                {r.nota && <div><span>Nota</span><span>{r.nota}</span></div>}
                <div>
                  <input
                    aria-label="Número de la devolución en la pasarela"
                    placeholder="Número de la devolución"
                    value={refs[r.id] ?? ''}
                    onChange={(e) => setRefs({ ...refs, [r.id]: e.target.value })}
                    style={{ margin: 0 }}
                  />
                  <button className="btn verde" style={{ whiteSpace: 'nowrap' }} disabled={ocupado === r.id || !(refs[r.id] ?? '').trim()} onClick={() => devuelto(r)}>
                    Ya la devolví
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="tarjeta" style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: 24, marginBottom: 8 }}>Complejos aprobados ({aprobados.length})</h3>
            {aprobados.map((c) => (
              <div key={c.id} className="fila" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--linea)' }}>
                <span><strong>{c.nombre}</strong> · {c.ciudad}</span>
                <span className="apagado peq">{c.dueno ?? ''} · {c.telefono}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
