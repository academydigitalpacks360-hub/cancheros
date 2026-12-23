import { useState, type FormEvent } from 'react';
import { API_URL, api, mensajeDe } from './api';
import { Aviso, Pie } from './ui';

/** Entrada con celular + código por SMS (la misma cuenta que usa la app). */
export function Entrar({ alEntrar }: { alEntrar: (token: string) => void }) {
  const [paso, setPaso] = useState<'tel' | 'codigo'>('tel');
  const [numero, setNumero] = useState('');
  const [codigo, setCodigo] = useState('');
  const [codigoDev, setCodigoDev] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [acepta, setAcepta] = useState(false);
  const limpio = numero.replace(/\D/g, '');
  const telefono = '+57' + limpio;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setCargando(true);
    try {
      if (paso === 'tel') {
        const r = await api<{ codigo_dev?: string }>('/auth/otp', { method: 'POST', body: { telefono } });
        setCodigoDev(r.codigo_dev ?? null);
        setPaso('codigo');
      } else {
        const r = await api<{ token: string }>('/auth/verificar', { method: 'POST', body: { telefono, codigo, acepta_terminos: true } });
        alEntrar(r.token);
      }
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="entrar">
      <div className="arte">
        <div>
          <h1>Cancheros<br />para complejos</h1>
          <p>Tu agenda, las reservas de la app y las de WhatsApp en un solo lugar.</p>
        </div>
      </div>
      <div className="form">
        <form onSubmit={enviar}>
          <h2>Entra a tu panel</h2>
          <p className="apagado" style={{ marginTop: 0 }}>Con el mismo celular de tu cuenta.</p>
          {paso === 'tel' ? (
            <>
              <label htmlFor="tel">Celular</label>
              <div className="fila" style={{ flexWrap: 'nowrap' }}>
                <span style={{ fontWeight: 700, padding: '0 4px' }}>+57</span>
                <input id="tel" type="tel" inputMode="tel" autoComplete="tel" placeholder="300 123 4567" value={numero} onChange={(e) => setNumero(e.target.value)} />
              </div>
              <label className="acepta">
                <input type="checkbox" checked={acepta} onChange={(e) => setAcepta(e.target.checked)} />
                <span>
                  Acepto los <a href={`${API_URL}/legal/terminos`} target="_blank" rel="noopener">Términos y condiciones</a> y autorizo el tratamiento
                  de mis datos según la <a href={`${API_URL}/legal/privacidad`} target="_blank" rel="noopener">Política de privacidad</a>.
                </span>
              </label>
              <button className="btn ancho" disabled={!/^3\d{9}$/.test(limpio) || !acepta || cargando}>{cargando ? 'Enviando…' : 'Enviarme el código'}</button>
            </>
          ) : (
            <>
              <label htmlFor="codigo">Código que te enviamos al {telefono}</label>
              <input id="codigo" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus placeholder="123456"
                style={{ fontSize: 26, letterSpacing: 8, textAlign: 'center', fontWeight: 700 }}
                value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))} />
              {codigoDev && <Aviso tipo="info" texto={`Modo desarrollo: tu código es ${codigoDev}`} />}
              <button className="btn ancho" disabled={codigo.length !== 6 || cargando}>{cargando ? 'Entrando…' : 'Entrar'}</button>
              <button type="button" className="btn sec ancho" style={{ marginTop: 8 }} onClick={() => { setPaso('tel'); setCodigo(''); setError(null); }}>Cambiar número</button>
            </>
          )}
          {error && <Aviso texto={error} />}
        </form>
        <Pie />
      </div>
    </div>
  );
}
