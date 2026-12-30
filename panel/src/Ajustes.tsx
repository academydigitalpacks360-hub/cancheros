import { useState, type FormEvent } from 'react';
import { api, mensajeDe, type Complejo } from './api';
import { Aviso, useConfigApp } from './ui';

/** Datos del complejo y reglas de reserva (anticipo y cancelación). */
export function Ajustes({ complejo, avisar, alGuardar }: { complejo: Complejo; avisar: (t: string) => void; alGuardar: () => void }) {
  const gratis = useConfigApp()?.cobros_activos === false;
  const [nombre, setNombre] = useState(complejo.nombre);
  const [direccion, setDireccion] = useState(complejo.direccion);
  const [telefono, setTelefono] = useState(complejo.telefono ?? '');
  const [anticipo, setAnticipo] = useState(complejo.anticipo_pct);
  const [horas, setHoras] = useState(complejo.cancelacion_gratis_horas);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await api(`/dueno/complejos/${complejo.id}`, {
        method: 'PATCH',
        body: { nombre: nombre.trim(), direccion: direccion.trim(), telefono: telefono.trim() || null, anticipo_pct: anticipo, cancelacion_gratis_horas: horas },
      });
      avisar('Guardaste los ajustes del complejo.');
      alGuardar();
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} style={{ maxWidth: 720 }}>
      <div className="cab"><h2>Ajustes del complejo</h2></div>
      <div className="tarjeta">
        <h3 style={{ fontSize: 24, marginBottom: 12 }}>Datos que ven los jugadores</h3>
        <div className="grid2">
          <div><label htmlFor="a-nombre">Nombre</label><input id="a-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={80} /></div>
          <div><label htmlFor="a-tel">Teléfono de contacto</label><input id="a-tel" type="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} maxLength={20} /></div>
        </div>
        <label htmlFor="a-dir">Dirección</label>
        <input id="a-dir" value={direccion} onChange={(e) => setDireccion(e.target.value)} />
        <p className="apagado peq" style={{ margin: 0 }}>Ciudad: {complejo.ciudad}. Para cambiar la ubicación en el mapa, escríbenos.</p>
      </div>

      <div className="tarjeta" style={{ marginTop: 16 }}>
        <h3 style={{ fontSize: 24, marginBottom: 12 }}>Reglas de reserva</h3>
        <label htmlFor="a-ant">Anticipo para apartar: {anticipo} %</label>
        <input id="a-ant" type="range" min={0} max={100} step={10} value={anticipo} onChange={(e) => setAnticipo(Number(e.target.value))} style={{ border: 0, padding: 0, accentColor: 'var(--verde)' }} />
        <p className="apagado peq" style={{ marginTop: -6 }}>
          {anticipo === 0 ? 'Los jugadores reservan sin pagar nada por adelantado. Ojo: así es más fácil que no lleguen.' : anticipo === 100 ? 'Los jugadores pagan todo al reservar.' : `Los jugadores pagan el ${anticipo} % al reservar y el resto en la cancha.`}
        </p>
        <label htmlFor="a-horas">Cancelación gratis hasta</label>
        <select id="a-horas" className="campo" value={horas} onChange={(e) => setHoras(Number(e.target.value))}>
          {[0, 1, 2, 3, 6, 12, 24, 48].map((h) => <option key={h} value={h}>{h === 0 ? 'Cualquier momento antes del partido' : `${h} ${h === 1 ? 'hora' : 'horas'} antes`}</option>)}
        </select>
        <p className="apagado peq" style={{ marginTop: -6 }}>Si cancelan después de eso, no se les devuelve el anticipo.</p>
        <p className="apagado peq">{gratis
          ? 'Durante el lanzamiento Cancheros es gratis: los jugadores reservan sin pagar en la app (te pagan todo en la cancha) y no hay comisiones. El anticipo se usará cuando se activen los pagos.'
          : `Comisión de la plataforma por reservas de la app: ${complejo.comision_pct} %. Las reservas que registras a mano no pagan comisión.`}</p>
      </div>
      {error && <Aviso texto={error} />}
      <button className="btn verde" style={{ marginTop: 16 }} disabled={guardando || nombre.trim().length < 2 || direccion.trim().length < 3}>
        {guardando ? 'Guardando…' : 'Guardar ajustes'}
      </button>
    </form>
  );
}
