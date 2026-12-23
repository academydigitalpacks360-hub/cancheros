import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aviso, Boton, Campo, Chip, Fila, T } from '@/components/ui';
import { api, mensajeDe, type CanchaAgenda, type FranjaAgenda } from '@/lib/api';
import { hora, pesos, rango } from '@/lib/formato';
import { useTema } from '@/lib/tema';

const PCTS = [10, 20, 30, 40, 50];

/** Hoja que sale desde abajo al tocar una franja de la agenda: registrar, bloquear, cancelar o lanzar relámpago. */
export function AccionesFranja({ cancha, franja: f, cerrar, listo }: {
  cancha: CanchaAgenda;
  franja: FranjaAgenda;
  cerrar: () => void;
  listo: (mensaje: string) => void;
}) {
  const t = useTema();
  const insets = useSafeAreaInsets();
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [pct, setPct] = useState(30);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState<null | 'cancelar' | 'relampago'>(null);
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
        body: {
          inicio: f.inicio,
          tipo,
          nombre_contacto: nombre.trim() || (tipo === 'bloqueo' ? 'Mantenimiento' : 'Cliente'),
          ...(telefono.trim() ? { telefono_contacto: telefono.trim() } : {}),
        },
      });
      return tipo === 'bloqueo' ? `Bloqueaste ${cancha.nombre} a las ${hora(f.inicio)}.` : 'Reserva registrada. Ya no aparece libre para los jugadores.';
    });

  const relampago = () =>
    hacer(async () => {
      const x = await api<{ notificados: number; precio: number }>(`/dueno/canchas/${cancha.id}/relampago`, { method: 'POST', body: { inicio: f.inicio, descuento_pct: pct } });
      return `Relámpago publicado a ${pesos(x.precio)}. Avisamos a ${x.notificados} jugadores cercanos.`;
    });

  const cancelar = (conRelampago: boolean) =>
    hacer(async () => {
      const x = await api<{ reembolso: number; relampago: { notificados: number } | null }>(`/dueno/reservas/${r!.id}/cancelar`, {
        method: 'POST',
        body: conRelampago ? { relampago_pct: pct } : {},
      });
      return [
        r!.origen === 'bloqueo' ? 'Quitaste el bloqueo.' : 'Reserva cancelada.',
        x.reembolso ? `Le devolvimos ${pesos(x.reembolso)} al jugador.` : '',
        x.relampago ? `Relámpago publicado; avisamos a ${x.relampago.notificados} jugadores.` : '',
      ].filter(Boolean).join(' ');
    });

  const selectorPct = (
    <View style={e.pcts}>
      {PCTS.map((p) => <Chip key={p} texto={`−${p} %`} activo={pct === p} onPress={() => setPct(p)} />)}
    </View>
  );

  const ocupada = r && (f.estado === 'ocupada' || f.estado === 'en_pago');

  return (
    <Modal transparent animationType="slide" visible onRequestClose={cerrar}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={e.fondo}>
        <Pressable style={StyleSheet.absoluteFill} onPress={cerrar} accessibilityLabel="Cerrar" />
        <View style={[e.hoja, { backgroundColor: t.fondo, paddingBottom: 16 + insets.bottom }]}>
          <View style={[e.agarre, { backgroundColor: t.linea }]} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18, paddingTop: 6 }}>
            <T v="subtitulo">{cancha.nombre} · {rango(f.inicio, f.fin)}</T>
            <T apagado style={{ marginBottom: 8 }}>Precio: {pesos(f.precio)}{f.descuento_pct ? ` (con −${f.descuento_pct} %)` : ''}</T>
            {error && <Aviso texto={error} />}

            {ocupada ? (
              <>
                <View style={[e.caja, { backgroundColor: t.suave }]}>
                  <Fila izq="Quién" der={r.cliente || '—'} />
                  <Fila izq="Cómo reservó" der={r.origen === 'app' ? 'Por la app' : r.origen === 'manual' ? 'Registro manual' : 'Bloqueo'} />
                  {r.origen !== 'bloqueo' && <Fila izq="Código" der={r.codigo} />}
                  {r.origen === 'app' && <Fila izq="Pagado por la app" der={pesos(r.pagado)} />}
                </View>
                {f.estado === 'en_pago' && <Aviso tipo="info" texto="Un jugador está pagando esta franja. Si no paga en 10 minutos, se libera sola." />}
                {futura && f.estado === 'ocupada' && (confirmar === null ? (
                  <View style={e.acciones}>
                    <Boton titulo={r.origen === 'bloqueo' ? 'Quitar bloqueo' : 'Cancelar reserva'} variante="peligro" onPress={() => setConfirmar('cancelar')} />
                    {r.origen !== 'bloqueo' && <Boton titulo="Cancelar y lanzar relámpago" variante="secundario" onPress={() => setConfirmar('relampago')} />}
                  </View>
                ) : (
                  <View style={e.acciones}>
                    {r.origen === 'app' && <T v="pequeno">Se le devolverá al jugador todo lo que pagó ({pesos(r.pagado)}).</T>}
                    {confirmar === 'relampago' && <><T v="etiqueta">Descuento para relanzarla</T>{selectorPct}</>}
                    <Boton titulo="Sí, confirmar" variante="peligro" cargando={ocupado} onPress={() => cancelar(confirmar === 'relampago')} />
                    <Boton titulo="No, volver" variante="secundario" onPress={() => setConfirmar(null)} />
                  </View>
                ))}
              </>
            ) : !futura ? (
              <T apagado>Esta franja ya pasó.</T>
            ) : (
              <>
                <T v="fuerte" style={{ marginTop: 6, marginBottom: 10 }}>Registrar una reserva de WhatsApp o teléfono</T>
                <Campo etiqueta="Nombre de quien reserva" valor={nombre} alCambiar={setNombre} placeholder="Ej. Carlos (WhatsApp)" max={60} />
                <Campo etiqueta="Celular (opcional)" valor={telefono} alCambiar={setTelefono} placeholder="300 123 4567" teclado="phone-pad" max={20} />
                <View style={e.acciones}>
                  <Boton titulo="Registrar reserva" cargando={ocupado} onPress={() => reservar('manual')} />
                  <Boton titulo="Bloquear (mantenimiento, torneo…)" variante="secundario" deshabilitado={ocupado} onPress={() => reservar('bloqueo')} />
                </View>
                <View style={[e.separador, { backgroundColor: t.linea }]} />
                {f.estado === 'relampago' && f.oferta_id ? (
                  <Boton
                    titulo="Quitar descuento relámpago"
                    variante="secundario"
                    cargando={ocupado}
                    onPress={() => hacer(async () => { await api(`/dueno/ofertas/${f.oferta_id}`, { method: 'DELETE' }); return 'Quitaste el descuento.'; })}
                  />
                ) : (
                  <>
                    <T v="fuerte">Lanzar con descuento relámpago</T>
                    <T v="pequeno" apagado>Avisamos a los jugadores que estén cerca.</T>
                    {selectorPct}
                    <Boton titulo={`Lanzar relámpago a ${pesos(Math.round((f.precio * (100 - pct)) / 100 / 100) * 100)}`} cargando={ocupado} onPress={relampago} />
                  </>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const e = StyleSheet.create({
  fondo: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  hoja: { borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '90%', width: '100%', maxWidth: 640, alignSelf: 'center' },
  agarre: { width: 44, height: 5, borderRadius: 3, alignSelf: 'center', marginTop: 10, marginBottom: 8 },
  caja: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4, marginVertical: 8 },
  acciones: { gap: 10, marginTop: 10 },
  pcts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 },
  separador: { height: StyleSheet.hairlineWidth, marginVertical: 18 },
});
