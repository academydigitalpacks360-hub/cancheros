import { useState, type FormEvent } from 'react';
import { api, mensajeDe } from './api';
import { Aviso } from './ui';

/** Registro de un complejo nuevo. Queda pendiente hasta que un admin lo apruebe. */
export function CrearComplejo({ primero, cancelar, listo }: { primero: boolean; cancelar?: () => void; listo: (id: string) => void }) {
  const [nombre, setNombre] = useState('');
  const [direccion, setDireccion] = useState('');
  const [ciudad, setCiudad] = useState('Bogotá');
  const [telefono, setTelefono] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [latTxt, setLatTxt] = useState('');
  const [lngTxt, setLngTxt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [buscando, setBuscando] = useState(false);

  const lat = coords?.lat ?? parseFloat(latTxt.replace(',', '.'));
  const lng = coords?.lng ?? parseFloat(lngTxt.replace(',', '.'));
  const coordsOk = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

  function miUbicacion() {
    if (!navigator.geolocation) return setError('Este navegador no puede leer tu ubicación. Escríbela a mano.');
    setBuscando(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setCoords({ lat: p.coords.latitude, lng: p.coords.longitude });
        setLatTxt(p.coords.latitude.toFixed(6));
        setLngTxt(p.coords.longitude.toFixed(6));
        setBuscando(false);
      },
      () => {
        setError('No pudimos leer tu ubicación. Escríbela a mano (la puedes copiar de Google Maps).');
        setBuscando(false);
      },
    );
  }

  async function crear(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const r = await api<{ id: string }>('/complejos', {
        method: 'POST',
        body: { nombre: nombre.trim(), direccion: direccion.trim(), ciudad: ciudad.trim(), lat, lng, ...(telefono.trim() ? { telefono: telefono.trim() } : {}) },
      });
      listo(r.id);
    } catch (err) {
      setError(mensajeDe(err));
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={crear} style={{ maxWidth: 720 }}>
      <div className="cab">
        <div>
          <h2>{primero ? 'Registra tu complejo' : 'Agregar otro complejo'}</h2>
          <p className="apagado" style={{ margin: '4px 0 0' }}>
            {primero ? 'Empieza con los datos básicos. Después agregas tus canchas, precios y horarios.' : 'Cada complejo tiene su propia agenda y sus canchas.'}
          </p>
        </div>
      </div>
      <div className="tarjeta">
        <div className="grid2">
          <div><label htmlFor="c-nombre">Nombre del complejo</label><input id="c-nombre" placeholder="Ej. El Potrero" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} /></div>
          <div><label htmlFor="c-tel">Teléfono de contacto</label><input id="c-tel" type="tel" placeholder="300 123 4567" value={telefono} onChange={(e) => setTelefono(e.target.value)} maxLength={20} /></div>
          <div><label htmlFor="c-dir">Dirección</label><input id="c-dir" placeholder="Calle 100 # 15-20" value={direccion} onChange={(e) => setDireccion(e.target.value)} /></div>
          <div><label htmlFor="c-ciudad">Ciudad</label><input id="c-ciudad" value={ciudad} onChange={(e) => setCiudad(e.target.value)} /></div>
        </div>
        <label>Ubicación en el mapa</label>
        <p className="apagado peq" style={{ margin: '2px 0 8px' }}>Con esto los jugadores te encuentran por cercanía. Si estás en el complejo, usa tu ubicación; si no, cópiala de Google Maps.</p>
        <button type="button" className="btn sec" onClick={miUbicacion} disabled={buscando}>{buscando ? 'Buscando…' : 'Usar mi ubicación actual'}</button>
        <div className="grid2" style={{ marginTop: 10 }}>
          <div><label htmlFor="c-lat">Latitud</label><input id="c-lat" inputMode="decimal" placeholder="4.685" value={latTxt} onChange={(e) => { setCoords(null); setLatTxt(e.target.value); }} /></div>
          <div><label htmlFor="c-lng">Longitud</label><input id="c-lng" inputMode="decimal" placeholder="-74.050" value={lngTxt} onChange={(e) => { setCoords(null); setLngTxt(e.target.value); }} /></div>
        </div>
      </div>
      {error && <Aviso texto={error} />}
      <div className="fila" style={{ marginTop: 16 }}>
        <button className="btn" disabled={guardando || nombre.trim().length < 2 || direccion.trim().length < 3 || ciudad.trim().length < 2 || !coordsOk}>
          {guardando ? 'Guardando…' : 'Registrar complejo'}
        </button>
        {cancelar && <button type="button" className="btn sec" onClick={cancelar}>Cancelar</button>}
      </div>
    </form>
  );
}
