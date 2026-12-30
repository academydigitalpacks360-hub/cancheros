import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { AccionesFranja } from '@/components/dueno/AccionesFranja';
import { NuevaCancha, NuevoComplejo } from '@/components/dueno/Alta';
import { FotosCancha } from '@/components/dueno/FotosCancha';
import { Aviso, Cargando, Chip, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, type CanchaAgenda, type CobrosDueno, type ComplejoDueno, type FranjaAgenda, type ResumenDia } from '@/lib/api';
import { abrirSoporte, useConfigApp } from '@/lib/ayuda';
import { fechaLocal, hora, nombreDia, pesos, tipoLargo } from '@/lib/formato';
import { preferencia } from '@/lib/preferencias';
import { useTema, type Tema } from '@/lib/tema';

const REFRESCO_MS = 30_000;
const CLAVE_COMPLEJO = 'cancheros.complejo';

/** Modo dueño: la agenda del día del complejo, cancha por cancha. */
export default function Agenda() {
  const [complejos, setComplejos] = useState<ComplejoDueno[] | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargarComplejos = useCallback(async () => {
    try {
      const { complejos } = await api<{ complejos: ComplejoDueno[] }>('/dueno/complejos');
      const guardado = await preferencia.leer(CLAVE_COMPLEJO);
      setComplejos(complejos);
      setElegido((actual) => {
        const id = actual ?? guardado;
        return complejos.some((c) => c.id === id) ? id : (complejos[0]?.id ?? null);
      });
      setError(null);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, []);

  useFocusEffect(useCallback(() => { void cargarComplejos(); }, [cargarComplejos]));

  const complejo = complejos?.find((c) => c.id === elegido);

  if (!complejos) {
    return <Pantalla>{error ? <View style={{ padding: 18 }}><Aviso texto={error} accion={{ titulo: 'Reintentar', onPress: cargarComplejos }} /></View> : <Cargando />}</Pantalla>;
  }

  if (!complejo) {
    return (
      <Pantalla>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={e.contenido} keyboardShouldPersistTaps="handled">
            <NuevoComplejo listo={cargarComplejos} />
          </ScrollView>
        </KeyboardAvoidingView>
      </Pantalla>
    );
  }

  return (
    <AgendaComplejo
      key={complejo.id}
      complejo={complejo}
      otros={complejos}
      elegir={(id) => { setElegido(id); void preferencia.guardar(CLAVE_COMPLEJO, id); }}
      recargarComplejos={cargarComplejos}
    />
  );
}

/** Comisión de partidos abiertos por pagar: cómo pagarla y qué queda bloqueado mientras tanto. */
function PagoPendiente({ cobros }: { cobros: CobrosDueno }) {
  const t = useTema();
  const config = useConfigApp();
  const { nequi, titular } = cobros.pagar_a;
  const nequiBonito = nequi.replace(/^57/, '').replace(/(\d{3})(\d{3})(\d+)/, '$1 $2 $3');
  return (
    <View style={[e.pago, { backgroundColor: t.avisoFondo, borderColor: t.naranja }]} accessibilityRole="summary">
      <T v="subtitulo" color={t.avisoTinta}>💰 Pago pendiente: {pesos(cobros.total)}</T>
      {cobros.pendientes.map((c) => (
        <T key={c.id} v="pequeno" color={t.avisoTinta}>
          • Partido abierto {nombreDia(new Date(c.inicio)).toLowerCase()} {hora(c.inicio)} ({c.cancha}): llegaron {c.asistentes} × {pesos(c.aporte)} = {pesos(c.recaudado)} · comisión {Number(c.comision_pct)} % = {pesos(c.valor)}
        </T>
      ))}
      <T v="pequeno" color={t.avisoTinta} style={{ marginTop: 6 }}>
        {nequi ? `Paga por Nequi al ${nequiBonito}${titular ? ` (${titular})` : ''} y envíanos el comprobante.` : 'Escríbenos por WhatsApp para pagar.'} Mientras no confirmemos el pago no puedes abrir partidos abiertos.
      </T>
      {config && (
        <Pressable
          onPress={() => abrirSoporte(config, `Envío el comprobante del pago de ${pesos(cobros.total)} por partidos abiertos.`)}
          style={e.botonWa}
          accessibilityRole="button">
          <T v="etiqueta" color="#fff">Enviar comprobante por WhatsApp</T>
        </Pressable>
      )}
    </View>
  );
}

function AgendaComplejo({ complejo, otros, elegir, recargarComplejos }: {
  complejo: ComplejoDueno;
  otros: ComplejoDueno[];
  elegir: (id: string) => void;
  recargarComplejos: () => Promise<void>;
}) {
  const configApp = useConfigApp();
  const t = useTema();
  const [fecha, setFecha] = useState(() => fechaLocal(new Date()));
  const [canchas, setCanchas] = useState<CanchaAgenda[] | null>(null);
  const [resumen, setResumen] = useState<ResumenDia | null>(null);
  const [canchaId, setCanchaId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<FranjaAgenda | null>(null);
  const [refrescando, setRefrescando] = useState(false);
  const [agregando, setAgregando] = useState(false);
  const [cobros, setCobros] = useState<CobrosDueno | null>(null);
  const enFoco = useRef(false);

  const cargar = useCallback(async () => {
    try {
      const [a, r] = await Promise.all([
        api<{ canchas: CanchaAgenda[] }>(`/dueno/complejos/${complejo.id}/agenda?fecha=${fecha}`),
        api<ResumenDia>(`/dueno/complejos/${complejo.id}/resumen?fecha=${fecha}`),
      ]);
      setCanchas(a.canchas);
      setResumen(r);
      api<CobrosDueno>('/dueno/cobros').then(setCobros).catch(() => {});
      setCanchaId((id) => (a.canchas.some((c) => c.id === id) ? id : (a.canchas[0]?.id ?? null)));
      setError(null);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [complejo.id, fecha]);

  // Se actualiza sola mientras la pantalla está abierta, para ver entrar las reservas.
  useFocusEffect(useCallback(() => {
    enFoco.current = true;
    void cargar();
    const i = setInterval(() => enFoco.current && void cargar(), REFRESCO_MS);
    return () => { enFoco.current = false; clearInterval(i); };
  }, [cargar]));

  useEffect(() => {
    if (!aviso) return;
    const x = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(x);
  }, [aviso]);

  const mover = (dias: number) => {
    const d = new Date(fecha + 'T12:00');
    d.setDate(d.getDate() + dias);
    setFecha(fechaLocal(d));
    setCanchas(null);
  };

  const cancha = canchas?.find((c) => c.id === canchaId) ?? null;
  const hoy = fechaLocal(new Date());

  return (
    <Pantalla>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={e.contenido}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refrescando} tintColor={t.verde} onRefresh={async () => { setRefrescando(true); await cargar(); setRefrescando(false); }} />}>
          <T v="etiqueta" color={t.naranjaTexto} style={{ marginTop: 8 }}>MODO DUEÑO</T>
          <T v="titulo" numberOfLines={2}>{complejo.nombre}</T>

          {otros.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={e.chips}>
              {otros.map((c) => <Chip key={c.id} texto={c.nombre} activo={c.id === complejo.id} onPress={() => elegir(c.id)} />)}
            </ScrollView>
          )}

          {!complejo.aprobado && (
            <Aviso tipo="info" texto="Tu complejo está en revisión. Mientras lo aprobamos puedes agregar canchas y registrar reservas, pero aún no sale en la app para los jugadores." />
          )}

          {/* Día */}
          <View style={e.dia}>
            <Pressable onPress={() => mover(-1)} style={[e.flecha, { backgroundColor: t.suave }]} accessibilityLabel="Día anterior" hitSlop={6}>
              <T v="subtitulo">‹</T>
            </Pressable>
            <Pressable onPress={() => { setFecha(hoy); setCanchas(null); }} style={{ flex: 1, alignItems: 'center' }} accessibilityLabel="Volver a hoy">
              <T v="subtitulo">{nombreDia(new Date(fecha + 'T12:00'))}</T>
              <T v="pequeno" apagado>{new Date(fecha + 'T12:00').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}</T>
            </Pressable>
            <Pressable onPress={() => mover(1)} style={[e.flecha, { backgroundColor: t.suave }]} accessibilityLabel="Día siguiente" hitSlop={6}>
              <T v="subtitulo">›</T>
            </Pressable>
          </View>

          {cobros && cobros.total > 0 && <PagoPendiente cobros={cobros} />}
          {aviso && <Aviso tipo="info" texto={aviso} />}
          {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', onPress: cargar }} />}

          {resumen && canchas && canchas.length > 0 && (
            <View style={e.kpis}>
              <Kpi t={t} titulo="Ocupación" valor={`${resumen.ocupacion_pct} %`} barra={resumen.ocupacion_pct} />
              <Kpi t={t} titulo="Ingresos del día" valor={pesos(Number(resumen.ingresos))} nota={`Te quedan ${pesos(Number(resumen.neto))}`} />
              <Kpi t={t} titulo="Por la app" valor={String(resumen.reservas_app)} nota={configApp?.cobros_activos === false ? 'Gratis' : `Comisión ${pesos(Number(resumen.comision))}`} />
              <Kpi t={t} titulo="Manuales" valor={String(resumen.reservas_manuales)} nota="Sin comisión" />
            </View>
          )}

          {!canchas ? (
            !error && <Cargando />
          ) : canchas.length === 0 || agregando ? (
            <View style={[e.tarjeta, { backgroundColor: t.tarjeta, borderColor: t.linea }]}>
              {canchas.length === 0 && <T apagado style={{ marginBottom: 12 }}>Aún no tienes canchas. Agrega la primera con su precio y horario.</T>}
              <NuevaCancha
                complejoId={complejo.id}
                numero={canchas.length + 1}
                cancelar={canchas.length ? () => setAgregando(false) : undefined}
                listo={() => { setAgregando(false); setAviso('Cancha agregada.'); void cargar(); void recargarComplejos(); }}
              />
            </View>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={e.chips}>
                {canchas.map((c) => <Chip key={c.id} texto={`${c.nombre} · ${c.tipo}`} activo={c.id === canchaId} onPress={() => setCanchaId(c.id)} />)}
                <Chip texto="+ Cancha" onPress={() => setAgregando(true)} />
              </ScrollView>

              {cancha && <FotosCancha complejoId={complejo.id} canchaId={cancha.id} nombre={cancha.nombre} />}

              {cancha && (cancha.franjas.length === 0 ? (
                <Aviso tipo="info" texto={`${cancha.nombre} no abre este día.`} />
              ) : (
                <View style={{ gap: 8 }}>
                  <T v="pequeno" apagado>Toca una hora para registrar una reserva, bloquearla o lanzarla con descuento.</T>
                  {cancha.franjas.map((f) => <FilaFranja key={f.inicio} t={t} f={f} onPress={() => setAbierta(f)} />)}
                  <T v="pequeno" apagado style={{ textAlign: 'center', marginTop: 6 }}>{tipoLargo(cancha.tipo)} · Se actualiza sola cada 30 segundos.</T>
                </View>
              ))}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      {abierta && cancha && (
        <AccionesFranja
          cancha={cancha}
          franja={abierta}
          cerrar={() => setAbierta(null)}
          listo={(m) => { setAbierta(null); setAviso(m); void cargar(); }}
          deuda={cobros?.total ?? 0}
          comisionPct={Number(complejo.comision_pct)}
          cobros={configApp?.cobros_activos !== false}
        />
      )}
    </Pantalla>
  );
}

function Kpi({ t, titulo, valor, nota, barra }: { t: Tema; titulo: string; valor: string; nota?: string; barra?: number }) {
  return (
    <View style={[e.kpi, { backgroundColor: t.tarjeta, borderColor: t.linea }]}>
      <T v="pequeno" apagado>{titulo}</T>
      <T v="subtitulo">{valor}</T>
      {barra !== undefined && (
        <View style={[e.barra, { backgroundColor: t.suave }]}>
          <View style={{ width: `${Math.min(100, barra)}%`, height: '100%', backgroundColor: t.verde, borderRadius: 3 }} />
        </View>
      )}
      {nota && <T v="pequeno" apagado numberOfLines={1}>{nota}</T>}
    </View>
  );
}

/** Colores de cada estado, los mismos del panel web. */
function estilo(t: Tema, f: FranjaAgenda): { fondo: string; tinta: string; texto: string; detalle?: string } {
  const r = f.reserva;
  if (f.estado === 'pasada') return { fondo: t.suave, tinta: t.apagado, texto: r ? (r.cliente ?? 'Ocupada') : 'Ya pasó' };
  if (f.estado === 'en_pago') return { fondo: t.avisoFondo, tinta: t.avisoTinta, texto: 'Jugador pagando…' };
  if (f.estado === 'relampago') return { fondo: t.oscuro ? '#3a2a00' : '#fff4cc', tinta: t.oscuro ? '#ffd966' : '#7a5600', texto: `Relámpago −${f.descuento_pct} %`, detalle: pesos(f.precio) };
  if (r?.convocatoria) return { fondo: t.oscuro ? '#3a1f0f' : '#ffe9da', tinta: t.oscuro ? '#ffc9a6' : '#8a3300', texto: `🏟️ Partido abierto ${r.convocatoria.aceptados}/${r.convocatoria.cupos}`, detalle: pesos(r.convocatoria.aporte) + ' c/u' };
  if (r && r.estado === 'no_show') return { fondo: t.errorFondo, tinta: t.errorTinta, texto: r.cliente || 'Reserva', detalle: 'No llegó' };
  if (r && r.origen === 'app') return { fondo: t.verde, tinta: t.blanco, texto: r.cliente || 'Reserva', detalle: 'App' };
  if (r && r.origen === 'manual') return { fondo: t.oscuro ? '#13304d' : '#dcebff', tinta: t.oscuro ? '#a9cfff' : '#0b4a8f', texto: r.cliente || 'Reserva', detalle: 'Manual' };
  if (r && r.origen === 'bloqueo') return { fondo: t.oscuro ? '#2a2a2a' : '#e4e4e4', tinta: t.apagado, texto: r.cliente || 'Bloqueada', detalle: 'Bloqueo' };
  return { fondo: t.tarjeta, tinta: t.tinta, texto: 'Libre', detalle: pesos(f.precio) };
}

function FilaFranja({ t, f, onPress }: { t: Tema; f: FranjaAgenda; onPress: () => void }) {
  const s = estilo(t, f);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${hora(f.inicio)}, ${s.texto}`}
      style={({ pressed }) => [e.franja, { backgroundColor: s.fondo, borderColor: t.linea, opacity: pressed ? 0.8 : 1 }]}>
      <T v="fuerte" color={s.tinta} style={{ width: 58, fontSize: 18 }}>{hora(f.inicio)}</T>
      <T v="fuerte" color={s.tinta} style={{ flex: 1 }} numberOfLines={1}>{s.texto}</T>
      {s.detalle && <T v="pequeno" color={s.tinta}>{s.detalle}</T>}
    </Pressable>
  );
}

const e = StyleSheet.create({
  pago: { borderRadius: 16, borderWidth: 2, padding: 14, gap: 4, marginBottom: 12 },
  botonWa: { backgroundColor: '#1f9e4f', borderRadius: 999, paddingVertical: 10, alignItems: 'center', marginTop: 8 },
  contenido: { padding: 18, paddingTop: 4, paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' },
  chips: { gap: 8, paddingVertical: 12 },
  dia: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 12 },
  flecha: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  kpi: { flexBasis: '47%', flexGrow: 1, borderRadius: 14, borderWidth: 1, padding: 12, gap: 2 },
  barra: { height: 6, borderRadius: 3, marginVertical: 4, overflow: 'hidden' },
  tarjeta: { borderRadius: 16, borderWidth: 1, padding: 16, marginTop: 12 },
  franja: { minHeight: 54, borderRadius: 12, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
});
