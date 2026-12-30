import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, mensajeDe, type CanchaAgenda, type CobrosDueno, type Complejo, type FranjaAgenda, type Resumen } from './api';
import { fechaISO, fechaLarga, hora, pesos, rango } from './formato';
import { Aviso, Dialogo, useConfigApp } from './ui';

const REFRESCO_MS = 30_000;

/** Agenda del día: todas las canchas por hora, números del día y acciones por franja. */
export function Agenda({ complejo, avisar, irACanchas }: { complejo: Complejo; avisar: (t: string) => void; irACanchas: () => void }) {
  const gratis = useConfigApp()?.cobros_activos === false;
  const [fecha, setFecha] = useState(() => fechaISO(new Date()));
  const [canchas, setCanchas] = useState<CanchaAgenda[] | null>(null);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<{ cancha: CanchaAgenda; franja: FranjaAgenda } | null>(null);
  const [cobros, setCobros] = useState<CobrosDueno | null>(null);

  const cargar = useCallback(async () => {
    try {
      const [a, r] = await Promise.all([
        api<{ canchas: CanchaAgenda[] }>(`/dueno/complejos/${complejo.id}/agenda?fecha=${fecha}`),
        api<Resumen>(`/dueno/complejos/${complejo.id}/resumen?fecha=${fecha}`),
      ]);
      setCanchas(a.canchas);
      setResumen(r);
      api<CobrosDueno>('/dueno/cobros').then(setCobros).catch(() => {});
      setError(null);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [complejo.id, fecha]);

  // Se actualiza sola para ver entrar las reservas de la app.
  useEffect(() => {
    void cargar();
    const i = setInterval(() => document.visibilityState === 'visible' && void cargar(), REFRESCO_MS);
    const alVolver = () => document.visibilityState === 'visible' && void cargar();
    document.addEventListener('visibilitychange', alVolver);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', alVolver); };
  }, [cargar]);

  const horas = useMemo(() => {
    const s = new Set<string>();
    canchas?.forEach((c) => c.franjas.forEach((f) => s.add(f.inicio)));
    return [...s].sort();
  }, [canchas]);

  const mover = (dias: number) => {
    const d = new Date(fecha + 'T12:00');
    d.setDate(d.getDate() + dias);
    setFecha(fechaISO(d));
    setCanchas(null);
  };

  return (
    <>
      <div className="cab">
        <div>
          <h2>{fechaLarga(new Date(fecha + 'T12:00'))}</h2>
          <p className="apagado peq" style={{ margin: '4px 0 0' }}>Toca una franja para registrar una reserva de WhatsApp, bloquearla o lanzarla con descuento.</p>
        </div>
        <div className="nav-dia">
          <button className="btn sec" onClick={() => mover(-1)} aria-label="Día anterior">‹</button>
          <input type="date" aria-label="Fecha" value={fecha} onChange={(e) => { if (e.target.value) { setFecha(e.target.value); setCanchas(null); } }} />
          <button className="btn sec" onClick={() => mover(1)} aria-label="Día siguiente">›</button>
          {fecha !== fechaISO(new Date()) && <button className="btn sec" onClick={() => { setFecha(fechaISO(new Date())); setCanchas(null); }}>Hoy</button>}
        </div>
      </div>

      {cobros && cobros.total > 0 && (
        <div className="aviso info" role="status" style={{ display: 'block' }}>
          <strong>💰 Pago pendiente: {pesos(cobros.total)}</strong> por {cobros.pendientes.length === 1 ? 'un partido abierto' : `${cobros.pendientes.length} partidos abiertos`}
          {' '}(comisión sobre los jugadores que llegaron).{' '}
          {cobros.pagar_a.nequi ? <>Paga por Nequi al <b>{cobros.pagar_a.nequi.replace(/^57/, '')}</b>{cobros.pagar_a.titular ? ` (${cobros.pagar_a.titular})` : ''} y envíanos el comprobante por WhatsApp.</> : 'Escríbenos por WhatsApp para pagar.'}
          {' '}Mientras no confirmemos el pago no puedes abrir partidos abiertos.
        </div>
      )}
      {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', fn: cargar }} />}

      {resumen && (
        <div className="kpis">
          <div className="kpi"><span>Ocupación</span><b>{resumen.ocupacion_pct} %</b><div className="barra"><i style={{ width: `${resumen.ocupacion_pct}%` }} /></div></div>
          <div className="kpi"><span>Ingresos del día</span><b>{pesos(resumen.ingresos)}</b><small>{gratis ? 'Sin comisiones durante el lanzamiento' : <>Te quedan {pesos(resumen.neto)} después de la comisión</>}</small></div>
          <div className="kpi"><span>Reservas por la app</span><b>{resumen.reservas_app}</b><small>{gratis ? 'Gratis' : <>Comisión: {pesos(resumen.comision)}</>}</small></div>
          <div className="kpi"><span>Reservas manuales</span><b>{resumen.reservas_manuales}</b><small>WhatsApp o teléfono, sin comisión</small></div>
        </div>
      )}

      {!canchas ? (
        !error && <p className="apagado">Cargando agenda…</p>
      ) : canchas.length === 0 ? (
        <div className="tarjeta">
          <h3 style={{ fontSize: 26 }}>Aún no tienes canchas</h3>
          <p className="apagado">Agrega tus canchas con su precio y horario para empezar a recibir reservas.</p>
          <button className="btn" onClick={irACanchas}>Agregar canchas</button>
        </div>
      ) : horas.length === 0 ? (
        <Aviso tipo="info" texto="Ninguna cancha abre este día. Puedes cambiar los horarios en Canchas y horarios." />
      ) : (
        <>
          <div className="scroll tarjeta" style={{ padding: 8 }}>
            <table className="agenda" style={{ minWidth: 140 + horas.length * 74 }}>
              <thead>
                <tr>
                  <th className="cancha-col">Cancha</th>
                  {horas.map((h) => <th key={h}>{hora(h)}</th>)}
                </tr>
              </thead>
              <tbody>
                {canchas.map((c) => {
                  const porInicio = new Map(c.franjas.map((f) => [f.inicio, f]));
                  return (
                    <tr key={c.id}>
                      <td className="cancha-col">{c.nombre}<small>Fútbol {c.tipo.slice(1)}</small></td>
                      {horas.map((h) => {
                        const f = porInicio.get(h);
                        return <td key={h}>{f ? <Celda f={f} onClick={() => setAbierta({ cancha: c, franja: f })} /> : null}</td>;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="leyenda">
            <span><i className="c-app" />App</span>
            <span><i className="c-manual" />Manual</span>
            <span><i className="c-relampago" />Relámpago</span>
            <span><i className="c-en_pago" />Jugador pagando</span>
            <span><i className="c-bloqueo" />Bloqueada</span>
            <span>Se actualiza sola cada 30 segundos.</span>
          </div>
        </>
      )}

      {abierta && (
        <AccionesFranja
          cancha={abierta.cancha}
          franja={abierta.franja}
          cerrar={() => setAbierta(null)}
          listo={(msg) => { setAbierta(null); avisar(msg); void cargar(); }}
        />
      )}
    </>
  );
}

function Celda({ f, onClick }: { f: FranjaAgenda; onClick: () => void }) {
  const r = f.reserva;
  let clase: string = f.estado;
  let texto = 'Libre';
  if (r && f.estado === 'ocupada') {
    clase = r.convocatoria ? 'relampago' : r.origen;
    texto = r.convocatoria
      ? `Partido abierto\n${r.convocatoria.aceptados}/${r.convocatoria.cupos}`
      : `${r.origen === 'app' ? 'App' : r.origen === 'manual' ? 'Manual' : 'Bloqueada'}\n${r.cliente ?? ''}`;
  } else if (f.estado === 'en_pago') texto = 'Pagando…';
  else if (f.estado === 'relampago') texto = `Relámpago\n−${f.descuento_pct} %`;
  else if (f.estado === 'pasada') { clase = 'libre c-pasada'; texto = '—'; }
  return (
    <button className={`celda c-${clase}`} onClick={onClick} style={{ whiteSpace: 'pre-line' }} title={texto.replace('\n', ' · ')}>
      {texto}
    </button>
  );
}

const PCTS = [10, 20, 30, 40, 50];
const POR_TIPO: Record<string, number> = { F5: 10, F6: 12, F7: 14, F8: 16, F9: 18, F11: 22 };

function AccionesFranja({ cancha, franja: f, cerrar, listo }: { cancha: CanchaAgenda; franja: FranjaAgenda; cerrar: () => void; listo: (m: string) => void }) {
  const gratis = useConfigApp()?.cobros_activos === false;
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [pct, setPct] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState<null | 'cancelar' | 'relampago'>(null);
  const total = POR_TIPO[cancha.tipo] ?? 10;
  const [cupos, setCupos] = useState(total);
  const [aporte, setAporte] = useState(() => String(Math.ceil(f.precio / total / 1000) * 1000));
  const futura = new Date(f.inicio).getTime() > Date.now();
  const r = f.reserva;

  const hacer = async (fn: () => Promise<string>) => {
    setOcupado(true);
    setError(null);
    try {
      listo(await fn());
    } catch (e) {
      setError(mensajeDe(e));
      setOcupado(false);
    }
  };

  const reservar = (tipo: 'manual' | 'bloqueo') =>
    hacer(async () => {
      await api(`/dueno/canchas/${cancha.id}/reservas`, {
        method: 'POST',
        body: { inicio: f.inicio, tipo, nombre_contacto: nombre.trim() || (tipo === 'bloqueo' ? 'Mantenimiento' : 'Cliente'), ...(telefono.trim() ? { telefono_contacto: telefono.trim() } : {}) },
      });
      return tipo === 'bloqueo' ? `Bloqueaste ${cancha.nombre} a las ${hora(f.inicio)}.` : `Reserva registrada. La franja ya no aparece libre en la app.`;
    });

  const relampago = () =>
    hacer(async () => {
      const x = await api<{ notificados: number; precio: number }>(`/dueno/canchas/${cancha.id}/relampago`, { method: 'POST', body: { inicio: f.inicio, descuento_pct: pct } });
      return `Relámpago publicado a ${pesos(x.precio)}. Avisamos a ${x.notificados} jugadores cercanos.`;
    });

  const partidoAbierto = () =>
    hacer(async () => {
      const x = await api<{ notificados: number }>(`/dueno/canchas/${cancha.id}/convocatoria`, { method: 'POST', body: { inicio: f.inicio, cupos, aporte: Number(aporte || 0) } });
      return `Partido abierto publicado. Avisamos a ${x.notificados} jugadores cercanos.`;
    });

  const cancelar = (conRelampago: boolean) =>
    hacer(async () => {
      const x = await api<{ reembolso: number; relampago: { notificados: number } | null }>(`/dueno/reservas/${r!.id}/cancelar`, {
        method: 'POST',
        body: conRelampago ? { relampago_pct: pct } : {},
      });
      return [
        'Reserva cancelada.',
        x.reembolso ? `Le devolvimos ${pesos(x.reembolso)} al jugador.` : '',
        x.relampago ? `Relámpago publicado; avisamos a ${x.relampago.notificados} jugadores.` : '',
      ].filter(Boolean).join(' ');
    });

  const selectorPct = (
    <div className="pcts" role="group" aria-label="Descuento">
      {PCTS.map((p) => <button key={p} type="button" aria-pressed={pct === p} onClick={() => setPct(p)}>−{p} %</button>)}
    </div>
  );

  return (
    <Dialogo titulo={`${cancha.nombre} · ${rango(f.inicio, f.fin)}`} subtitulo={`Precio: ${pesos(f.precio)}${f.descuento_pct ? ` (con −${f.descuento_pct} %)` : ''}`} cerrar={cerrar}>
      {error && <Aviso texto={error} />}

      {r && (f.estado === 'ocupada' || f.estado === 'en_pago') ? (
        <>
          <div className="datos">
            <div><span>Quién</span><b>{r.cliente || '—'}</b></div>
            <div><span>Cómo reservó</span><b>{r.origen === 'app' ? 'Por la app' : r.origen === 'manual' ? 'Registro manual' : 'Bloqueo'}</b></div>
            {r.origen !== 'bloqueo' && <div><span>Código</span><b>{r.codigo}</b></div>}
            {r.origen === 'app' && (gratis && !r.pagado
              ? <div><span>Te paga en la cancha</span><b>{pesos(f.precio)}</b></div>
              : <div><span>Pagado por la app</span><b>{pesos(r.pagado)}</b></div>)}
            {r.origen === 'app' && r.reputacion && (
              <div><span>Asistencia</span><b>{r.reputacion.partidos + r.reputacion.ausencias === 0
                ? '🆕 Jugador nuevo'
                : `${r.reputacion.ausencias ? '⚠️' : '✅'} Llegó a ${r.reputacion.partidos} de ${r.reputacion.partidos + r.reputacion.ausencias}`} · {r.reputacion.nivel_nombre}, {r.reputacion.puntos} pts</b></div>
            )}
            {r.convocatoria && <div><span>Partido abierto</span><b>{r.convocatoria.aceptados} de {r.convocatoria.cupos} apuntados · {pesos(r.convocatoria.aporte)} c/u</b></div>}
          </div>
          {f.estado === 'en_pago' && <Aviso tipo="info" texto="Un jugador está pagando esta franja. Si no paga en 10 minutos, se libera sola." />}
          {futura && f.estado === 'ocupada' && (
            confirmar === null ? (
              <div className="acciones">
                <button className="btn peligro" onClick={() => setConfirmar('cancelar')}>{r.origen === 'bloqueo' ? 'Quitar bloqueo' : 'Cancelar reserva'}</button>
                {r.origen !== 'bloqueo' && <button className="btn sec" onClick={() => setConfirmar('relampago')}>Cancelar y lanzar como relámpago</button>}
              </div>
            ) : (
              <>
                {r.origen === 'app' && <p className="peq">Se le devolverá al jugador todo lo que pagó ({pesos(r.pagado)}).</p>}
                {confirmar === 'relampago' && <><label>Descuento para relanzarla</label>{selectorPct}</>}
                <div className="acciones">
                  <button className="btn peligro" disabled={ocupado} onClick={() => cancelar(confirmar === 'relampago')}>
                    {ocupado ? 'Cancelando…' : 'Sí, confirmar'}
                  </button>
                  <button className="btn sec" onClick={() => setConfirmar(null)}>No, volver</button>
                </div>
              </>
            )
          )}
        </>
      ) : !futura ? (
        <p className="apagado">Esta franja ya pasó.</p>
      ) : (
        <>
          <hr className="separador" />
          <label htmlFor="nombre">Nombre de quien reserva</label>
          <input id="nombre" placeholder="Ej. Carlos (WhatsApp)" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} />
          <label htmlFor="telefono">Celular (opcional)</label>
          <input id="telefono" type="tel" placeholder="300 123 4567" value={telefono} onChange={(e) => setTelefono(e.target.value)} maxLength={20} />
          <div className="acciones">
            <button className="btn verde" disabled={ocupado} onClick={() => reservar('manual')}>Registrar reserva</button>
            <button className="btn sec" disabled={ocupado} onClick={() => reservar('bloqueo')}>Bloquear (mantenimiento, torneo…)</button>
          </div>
          <hr className="separador" />
          <label>Abrir partido abierto (para llenar la cancha)</label>
          <p className="apagado peq" style={{ margin: '2px 0 0' }}>Avisamos a los jugadores cercanos; se apuntan sueltos desde la app y cada uno paga su parte al llegar.</p>
          <div className="pcts" role="group" aria-label="Cupos">
            {[...new Set([total - 4, total - 2, total])].filter((n) => n >= 2).map((n) => (
              <button key={n} type="button" aria-pressed={cupos === n} onClick={() => { setCupos(n); setAporte(String(Math.ceil(f.precio / n / 1000) * 1000)); }}>{n} jugadores</button>
            ))}
          </div>
          <label htmlFor="aporte">Cada jugador paga</label>
          <input id="aporte" inputMode="numeric" value={aporte} onChange={(e) => setAporte(e.target.value.replace(/\D/g, ''))} />
          <p className="apagado peq">Con {cupos} jugadores recibes {pesos(cupos * Number(aporte || 0))} (la hora vale {pesos(f.precio)}).</p>
          <button className="btn ancho" disabled={ocupado} onClick={partidoAbierto}>Publicar partido abierto</button>
          <hr className="separador" />
          {f.estado === 'relampago' && f.oferta_id ? (
            <button className="btn sec ancho" disabled={ocupado} onClick={() => hacer(async () => { await api(`/dueno/ofertas/${f.oferta_id}`, { method: 'DELETE' }); return 'Quitaste el descuento.'; })}>
              Quitar descuento relámpago
            </button>
          ) : (
            <>
              <label>Lanzar con descuento relámpago</label>
              <p className="apagado peq" style={{ margin: '2px 0 0' }}>Avisamos a los jugadores que estén cerca.</p>
              {selectorPct}
              <button className="btn ancho" disabled={ocupado} onClick={relampago}>Lanzar relámpago a {pesos(Math.round((f.precio * (100 - pct)) / 100 / 100) * 100)}</button>
            </>
          )}
        </>
      )}
    </Dialogo>
  );
}
