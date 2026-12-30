import { useConfigApp } from '@/lib/ayuda';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DibujoCancha } from '@/components/Cancha';
import { Galeria } from '@/components/Galeria';
import { Aviso, Boton, Cargando, Chip, Pantalla, T } from '@/components/ui';
import { api, ApiError, mensajeDe, type CanchaDetalle, type Franja, type Reserva } from '@/lib/api';
import { fechaLocal, hora, nombreDia, pesos, rango, tipoLargo } from '@/lib/formato';
import { useTema } from '@/lib/tema';

/** Detalle de una cancha: días, franjas libres y botón para apartar. */
export default function DetalleCancha() {
  const configApp = useConfigApp();
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTema();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(Date.now() + i * 864e5)), []);
  const [dia, setDia] = useState(0);
  const [cancha, setCancha] = useState<CanchaDetalle | null>(null);
  const [franjas, setFranjas] = useState<Franja[] | null>(null);
  const [elegida, setElegida] = useState<Franja | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [apartando, setApartando] = useState(false);

  const cargar = useCallback(async () => {
    setError(null);
    try {
      const [c, d] = await Promise.all([
        api<CanchaDetalle>(`/canchas/${id}`),
        api<{ franjas: Franja[] }>(`/canchas/${id}/disponibilidad?fecha=${fechaLocal(dias[dia])}`),
      ]);
      setCancha(c);
      setFranjas(d.franjas);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [id, dia, dias]);

  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  async function apartar() {
    if (!elegida) return;
    setApartando(true);
    setError(null);
    try {
      const r = await api<Reserva>('/reservas', { method: 'POST', body: { cancha_id: id, inicio: elegida.inicio } });
      setElegida(null);
      // Lanzamiento gratis: la reserva ya queda confirmada y no hay nada que pagar en la app.
      if (r.estado === 'confirmada') router.push({ pathname: '/confirmada/[id]', params: { id: r.id } });
      else router.push({ pathname: '/pagar/[id]', params: { id: r.id } });
    } catch (e) {
      setError(mensajeDe(e));
      if (e instanceof ApiError && e.status === 409) {
        setElegida(null);
        void cargar();
      }
    } finally {
      setApartando(false);
    }
  }

  const anchoPortada = Math.min(width, 640) - 36;
  const libres = franjas?.filter((f) => f.estado === 'libre' || f.estado === 'relampago').length ?? 0;

  return (
    <Pantalla>
      <View style={e.barra}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" style={e.volver}>
          <T v="fuerte" color={t.verde}>‹ Volver</T>
        </Pressable>
      </View>
      {!cancha && !error ? (
        <Cargando />
      ) : (
        <>
          <ScrollView contentContainerStyle={e.contenido}>
            {cancha && (
              <>
                <View style={e.portada}>
                  {cancha.fotos.length ? (
                    <Galeria fotos={cancha.fotos} ancho={anchoPortada} alto={anchoPortada * 0.62} />
                  ) : (
                    <DibujoCancha tipo={cancha.tipo} ancho={anchoPortada} alto={anchoPortada * 0.55} balon />
                  )}
                </View>
                <T v="titulo">{cancha.complejo} · {cancha.nombre}</T>
                <T apagado v="pequeno">{cancha.direccion}, {cancha.ciudad}</T>
                <View style={e.etiquetas}>
                  {[tipoLargo(cancha.tipo), cancha.techada ? 'Techada' : 'Al aire libre', `${pesos(cancha.precio_hora)} / hora`].map((x) => (
                    <View key={x} style={[e.etiqueta, { backgroundColor: t.suave }]}><T v="etiqueta">{x}</T></View>
                  ))}
                </View>
              </>
            )}

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={e.dias}>
              {dias.map((d, i) => (
                <Chip key={i} texto={nombreDia(d)} activo={dia === i} onPress={() => { setDia(i); setElegida(null); setFranjas(null); }} />
              ))}
            </ScrollView>

            {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', onPress: cargar }} />}

            {!franjas ? (
              <Cargando />
            ) : franjas.length === 0 ? (
              <Aviso tipo="info" texto="Esta cancha no abre ese día." />
            ) : (
              <>
                <T v="pequeno" apagado style={{ marginBottom: 8 }}>{libres ? `${libres} horarios libres` : 'Todo ocupado este día'}{franjas.some((f) => f.partido) ? ' · ⚽ toca un partido abierto para apuntarte suelto' : ''}</T>
                <View style={e.grilla}>
                  {franjas.map((f) => {
                    const disponible = f.estado === 'libre' || f.estado === 'relampago';
                    const sel = elegida?.inicio === f.inicio;
                    const flash = f.estado === 'relampago';
                    if (f.partido) {
                      const p = f.partido;
                      return (
                        <Pressable
                          key={f.inicio}
                          onPress={() => router.push({ pathname: '/partido/[id]', params: { id: p.id } })}
                          accessibilityRole="button"
                          accessibilityLabel={`${hora(f.inicio)}, partido abierto, ${pesos(p.aporte)} por jugador, únete`}
                          style={[e.franja, { borderColor: t.naranja, backgroundColor: t.avisoFondo }]}>
                          <T v="fuerte" color={t.avisoTinta}>{hora(f.inicio)}</T>
                          <T v="pequeno" color={t.avisoTinta} style={{ fontSize: 13 }}>⚽ Únete · {pesos(p.aporte)}</T>
                          <T v="pequeno" color={t.avisoTinta} style={{ fontSize: 11 }}>{p.aceptados}/{p.cupos} apuntados</T>
                        </Pressable>
                      );
                    }
                    return (
                      <Pressable
                        key={f.inicio}
                        disabled={!disponible}
                        onPress={() => setElegida(sel ? null : f)}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: !disponible, selected: sel }}
                        accessibilityLabel={`${hora(f.inicio)}, ${disponible ? pesos(f.precio) : 'ocupada'}`}
                        style={[
                          e.franja,
                          { borderColor: sel ? t.verde : flash ? t.naranja : t.linea, backgroundColor: sel ? t.verde : disponible ? t.tarjeta : t.suave },
                        ]}>
                        <T v="fuerte" color={sel ? t.blanco : disponible ? t.tinta : t.apagado} style={!disponible && { textDecorationLine: 'line-through' }}>
                          {hora(f.inicio)}
                        </T>
                        <T v="pequeno" color={sel ? t.blanco : flash ? t.naranjaTexto : t.apagado} style={{ fontSize: 13 }}>
                          {!disponible ? (f.estado === 'pasada' ? 'Ya pasó' : 'Ocupada') : flash ? `−${f.descuento_pct}% · ${pesos(f.precio)}` : pesos(f.precio)}
                        </T>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
            {cancha && (
              <T v="pequeno" apagado style={{ marginTop: 16 }}>
                {configApp && configApp.cobros_activos === false
                  ? 'Reservar es gratis: pagas todo en la cancha. Si no puedes ir, cancela en la app; cada vez que faltas sin avisar pierdes puntos.'
                  : `Apartas con el ${cancha.anticipo_pct} % y pagas el resto en la cancha. Cancelación gratis hasta ${cancha.cancelacion_gratis_horas} horas antes.`}
              </T>
            )}
          </ScrollView>
          <View style={[e.pie, { backgroundColor: t.tarjeta, borderTopColor: t.linea, paddingBottom: 12 + insets.bottom }]}>
            <Boton
              titulo={elegida ? `${configApp?.cobros_activos === false ? 'Reservar' : 'Apartar'} ${rango(elegida.inicio, elegida.fin)} · ${pesos(elegida.precio)}` : 'Elige un horario'}
              deshabilitado={!elegida}
              cargando={apartando}
              onPress={apartar}
            />
          </View>
        </>
      )}
    </Pantalla>
  );
}

const e = StyleSheet.create({
  barra: { paddingHorizontal: 18, height: 44, justifyContent: 'center' },
  volver: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  contenido: { padding: 18, paddingTop: 0, maxWidth: 640, width: '100%', alignSelf: 'center' },
  portada: { borderRadius: 18, overflow: 'hidden', marginBottom: 14 },
  etiquetas: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  etiqueta: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  dias: { gap: 8, paddingVertical: 16 },
  grilla: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  franja: { width: '31.5%', minHeight: 60, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  pie: { padding: 12, paddingHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth },
});
