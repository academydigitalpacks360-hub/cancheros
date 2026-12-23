import { useCallback, useEffect, useState } from 'react';
import { API_URL, api, mensajeDe, TIPOS, type Cancha, type Complejo, type Horario, type TipoCancha } from './api';
import { DIAS, pesos, tipoLargo } from './formato';
import { Aviso } from './ui';

const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0]; // lunes primero
type FilaHorario = { abierto: boolean; abre: string; cierra: string };
type Semana = Record<number, FilaHorario>;

const semanaDe = (hs: Horario[]): Semana =>
  Object.fromEntries(
    ORDEN_DIAS.map((d) => {
      const h = hs.find((x) => x.dia_semana === d);
      return [d, h ? { abierto: true, abre: h.abre, cierra: h.cierra } : { abierto: false, abre: '08:00', cierra: '23:00' }];
    }),
  );

const horariosDe = (s: Semana): Horario[] =>
  ORDEN_DIAS.filter((d) => s[d].abierto).map((d) => ({ dia_semana: d, abre: s[d].abre, cierra: s[d].cierra }));

const SEMANA_TIPICA: Horario[] = ORDEN_DIAS.map((d) => ({ dia_semana: d, abre: '08:00', cierra: '00:00' }));

/** Canchas del complejo: precio, estado y horario de cada una, y alta de canchas nuevas. */
export function Canchas({ complejo, avisar }: { complejo: Complejo; avisar: (t: string) => void }) {
  const [canchas, setCanchas] = useState<Cancha[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nueva, setNueva] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const r = await api<{ canchas: Cancha[] }>(`/dueno/complejos/${complejo.id}/canchas`);
      setCanchas(r.canchas);
      setError(null);
      if (!r.canchas.length) setNueva(true);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [complejo.id]);

  useEffect(() => { void cargar(); }, [cargar]);

  return (
    <>
      <div className="cab">
        <div>
          <h2>Canchas y horarios</h2>
          <p className="apagado peq" style={{ margin: '4px 0 0' }}>El precio y el horario que pongas aquí es lo que ven los jugadores en la app.</p>
        </div>
        {!nueva && <button className="btn" onClick={() => setNueva(true)}>+ Agregar cancha</button>}
      </div>
      {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', fn: cargar }} />}
      {!canchas && !error && <p className="apagado">Cargando…</p>}
      <div className="canchas">
        {nueva && (
          <NuevaCancha
            complejoId={complejo.id}
            cancelar={canchas?.length ? () => setNueva(false) : undefined}
            listo={(n) => { setNueva(false); avisar(`Agregaste ${n}.`); void cargar(); }}
          />
        )}
        {canchas?.map((c) => <TarjetaCancha key={c.id} c={c} avisar={avisar} recargar={cargar} />)}
      </div>
    </>
  );
}

function TarjetaCancha({ c, avisar, recargar }: { c: Cancha; avisar: (t: string) => void; recargar: () => void }) {
  const [precio, setPrecio] = useState(String(c.precio_hora));
  const [semana, setSemana] = useState(() => semanaDe(c.horarios));
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const porDia = (hs: Horario[]) => hs.map((h) => `${h.dia_semana}-${h.abre}-${h.cierra}`).sort().join();
  const cambiado = Number(precio) !== c.precio_hora || porDia(horariosDe(semana)) !== porDia(c.horarios);

  async function guardar() {
    const p = Number(precio.replace(/\D/g, ''));
    if (!p) return setError('Escribe un precio válido.');
    setGuardando(true);
    setError(null);
    try {
      if (p !== c.precio_hora) await api(`/dueno/canchas/${c.id}`, { method: 'PATCH', body: { precio_hora: p } });
      await api(`/canchas/${c.id}/horarios`, { method: 'PUT', body: { horarios: horariosDe(semana) } });
      avisar(`Guardaste los cambios de ${c.nombre}.`);
      recargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setGuardando(false);
    }
  }

  async function alternarActiva() {
    try {
      await api(`/dueno/canchas/${c.id}`, { method: 'PATCH', body: { activa: !c.activa } });
      avisar(c.activa ? `${c.nombre} ya no aparece en la app.` : `${c.nombre} vuelve a aparecer en la app.`);
      recargar();
    } catch (e) {
      setError(mensajeDe(e));
    }
  }

  return (
    <div className="tarjeta cancha-card">
      <div className="fila" style={{ justifyContent: 'space-between' }}>
        <h3>{c.nombre}</h3>
        <span className={`etiqueta ${c.activa ? '' : 'off'}`}>{c.activa ? 'Visible en la app' : 'Oculta'}</span>
      </div>
      <p className="apagado peq" style={{ margin: '2px 0 12px' }}>
        {tipoLargo(c.tipo)} · {c.techada ? 'Techada' : 'Al aire libre'} · turnos de {c.duracion_min} min
      </p>
      <FotosCancha c={c} recargar={recargar} />
      <label htmlFor={`p-${c.id}`}>Precio por hora</label>
      <input id={`p-${c.id}`} inputMode="numeric" value={precio} onChange={(e) => setPrecio(e.target.value.replace(/\D/g, ''))} />
      <EditorHorario semana={semana} cambiar={setSemana} />
      {error && <Aviso texto={error} />}
      <div className="fila">
        <button className="btn verde" disabled={!cambiado || guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar cambios'}</button>
        <button className="btn sec" onClick={alternarActiva}>{c.activa ? 'Ocultar de la app' : 'Mostrar en la app'}</button>
      </div>
    </div>
  );
}

function NuevaCancha({ complejoId, cancelar, listo }: { complejoId: string; cancelar?: () => void; listo: (nombre: string) => void }) {
  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<TipoCancha>('F5');
  const [techada, setTechada] = useState(false);
  const [precio, setPrecio] = useState('');
  const [duracion, setDuracion] = useState(60);
  const [semana, setSemana] = useState(() => semanaDe(SEMANA_TIPICA));
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function crear() {
    setGuardando(true);
    setError(null);
    try {
      await api(`/complejos/${complejoId}/canchas`, {
        method: 'POST',
        body: { nombre: nombre.trim(), tipo, techada, precio_hora: Number(precio), duracion_min: duracion, horarios: horariosDe(semana) },
      });
      listo(nombre.trim());
    } catch (e) {
      setError(mensajeDe(e));
      setGuardando(false);
    }
  }

  return (
    <div className="tarjeta cancha-card" style={{ borderColor: 'var(--naranja)' }}>
      <h3>Nueva cancha</h3>
      <div className="grid2" style={{ marginTop: 12 }}>
        <div><label htmlFor="n-nombre">Nombre</label><input id="n-nombre" placeholder="Ej. Cancha 3" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} /></div>
        <div>
          <label htmlFor="n-tipo">Tipo</label>
          <select id="n-tipo" className="campo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoCancha)}>
            {TIPOS.map((t) => <option key={t} value={t}>{tipoLargo(t)}</option>)}
          </select>
        </div>
        <div><label htmlFor="n-precio">Precio por hora</label><input id="n-precio" inputMode="numeric" placeholder="90000" value={precio} onChange={(e) => setPrecio(e.target.value.replace(/\D/g, ''))} /></div>
        <div>
          <label htmlFor="n-dur">Duración del turno</label>
          <select id="n-dur" className="campo" value={duracion} onChange={(e) => setDuracion(Number(e.target.value))}>
            {[60, 90, 120].map((m) => <option key={m} value={m}>{m} minutos</option>)}
          </select>
        </div>
      </div>
      <label className="fila" style={{ gap: 8, marginBottom: 6 }}>
        <input type="checkbox" checked={techada} onChange={(e) => setTechada(e.target.checked)} /> Es techada
      </label>
      {precio && <p className="apagado peq" style={{ margin: 0 }}>Los jugadores verán {pesos(Number(precio))} por hora.</p>}
      <EditorHorario semana={semana} cambiar={setSemana} />
      {error && <Aviso texto={error} />}
      <div className="fila">
        <button className="btn" disabled={!nombre.trim() || !Number(precio) || guardando} onClick={crear}>{guardando ? 'Guardando…' : 'Agregar cancha'}</button>
        {cancelar && <button className="btn sec" onClick={cancelar}>Cancelar</button>}
      </div>
    </div>
  );
}

/** Horario por día de la semana. "00:00" como cierre significa medianoche. */
function EditorHorario({ semana, cambiar }: { semana: Semana; cambiar: (s: Semana) => void }) {
  const fijar = (d: number, cambio: Partial<FilaHorario>) => cambiar({ ...semana, [d]: { ...semana[d], ...cambio } });
  const copiarLunes = () => cambiar(Object.fromEntries(ORDEN_DIAS.map((d) => [d, { ...semana[1] }])) as Semana);
  return (
    <>
      <div className="fila" style={{ justifyContent: 'space-between', marginTop: 6 }}>
        <label>Horario</label>
        <button type="button" className="btn sec" style={{ minHeight: 36, padding: '0 12px', fontSize: 14 }} onClick={copiarLunes}>Usar el del lunes para todos</button>
      </div>
      <table className="horarios">
        <tbody>
          {ORDEN_DIAS.map((d) => (
            <tr key={d}>
              <td>
                <label className="fila" style={{ gap: 8, fontWeight: 500 }}>
                  <input type="checkbox" checked={semana[d].abierto} onChange={(e) => fijar(d, { abierto: e.target.checked })} /> {DIAS[d]}
                </label>
              </td>
              {semana[d].abierto ? (
                <>
                  <td><input type="time" aria-label={`${DIAS[d]} abre`} value={semana[d].abre} onChange={(e) => fijar(d, { abre: e.target.value })} /></td>
                  <td><input type="time" aria-label={`${DIAS[d]} cierra`} value={semana[d].cierra} onChange={(e) => fijar(d, { cierra: e.target.value })} /></td>
                </>
              ) : (
                <td colSpan={2} className="apagado peq">Cerrado</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** Reduce la imagen a 1200 px de ancho en JPEG antes de subirla. */
function reducir(archivo: File): Promise<string> {
  return new Promise((resolver, fallar) => {
    const img = new Image();
    img.onload = () => {
      const escala = Math.min(1, 1200 / img.width);
      const lienzo = document.createElement('canvas');
      lienzo.width = Math.round(img.width * escala);
      lienzo.height = Math.round(img.height * escala);
      lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height);
      URL.revokeObjectURL(img.src);
      resolver(lienzo.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => fallar(new Error('Ese archivo no es una foto.'));
    img.src = URL.createObjectURL(archivo);
  });
}

const MAX_FOTOS = 6;

function FotosCancha({ c, recargar }: { c: Cancha; recargar: () => void }) {
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const faltan = 3 - c.fotos.length;

  async function subir(archivos: FileList | null) {
    if (!archivos?.length) return;
    setSubiendo(true);
    setError(null);
    try {
      for (const a of [...archivos].slice(0, MAX_FOTOS - c.fotos.length)) {
        await api(`/dueno/canchas/${c.id}/fotos`, { method: 'POST', body: { imagen: await reducir(a) } });
      }
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setSubiendo(false);
      recargar();
    }
  }

  async function quitar(id: string) {
    if (!confirm('¿Borrar esta foto?')) return;
    try {
      await api(`/dueno/fotos/${id}`, { method: 'DELETE' });
      recargar();
    } catch (e) {
      setError(mensajeDe(e));
    }
  }

  return (
    <>
      <label>Fotos ({c.fotos.length} de {MAX_FOTOS})</label>
      {faltan > 0 && <p className="falta">Sube al menos 3 fotos: las canchas con fotos reciben más reservas.</p>}
      <div className="fotos">
        {c.fotos.map((f, i) => (
          <div className="foto" key={f.id}>
            <img src={API_URL + f.url} alt={`Foto ${i + 1} de ${c.nombre}`} loading="lazy" />
            {i === 0 && <span className="portada">PORTADA</span>}
            <button className="quitar" aria-label={`Borrar foto ${i + 1}`} onClick={() => quitar(f.id)}>×</button>
          </div>
        ))}
        {c.fotos.length < MAX_FOTOS && (
          <label className="foto agregar">
            <input type="file" accept="image/jpeg,image/png" multiple disabled={subiendo} onChange={(e) => { void subir(e.target.files); e.target.value = ''; }} />
            {subiendo ? 'Subiendo…' : <><span style={{ fontSize: 24 }}>＋</span>Agregar fotos</>}
          </label>
        )}
      </div>
      {error && <Aviso texto={error} />}
    </>
  );
}
