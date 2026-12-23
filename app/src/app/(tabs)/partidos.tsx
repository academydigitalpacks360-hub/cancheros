import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { TarjetaConvocatoria } from '@/components/Convocatoria';
import { Aviso, Cargando, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, type Convocatoria } from '@/lib/api';
import { preferencia } from '@/lib/preferencias';
import { useTema } from '@/lib/tema';
import { useUbicacion } from '@/lib/ubicacion';

/** Partidos cerca que necesitan jugadores, y las convocatorias propias. */
export default function Partidos() {
  const t = useTema();
  const ubicacion = useUbicacion();
  const [cerca, setCerca] = useState<Convocatoria[] | null>(null);
  const [mias, setMias] = useState<Convocatoria[]>([]);
  const [radio, setRadio] = useState(15);
  const [error, setError] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const cargar = useCallback(async () => {
    if (!ubicacion) return;
    try {
      const km = Number(await preferencia.leer('cancheros.distancia')) || 15;
      setRadio(km);
      const [a, b] = await Promise.all([
        api<{ convocatorias: Convocatoria[] }>(`/convocatorias?lat=${ubicacion.lat}&lng=${ubicacion.lng}&radio_km=${km}`),
        api<{ convocatorias: Convocatoria[] }>('/me/convocatorias'),
      ]);
      setCerca(a.convocatorias);
      setMias(b.convocatorias);
      setError(null);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [ubicacion]);

  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  const misIds = new Set(mias.map((m) => m.id));
  const abiertas = (cerca ?? []).filter((c) => !misIds.has(c.id));

  return (
    <Pantalla>
      <ScrollView
        contentContainerStyle={e.contenido}
        refreshControl={<RefreshControl refreshing={refrescando} tintColor={t.verde} onRefresh={async () => { setRefrescando(true); await cargar(); setRefrescando(false); }} />}>
        <T v="titulo" style={{ marginTop: 8 }}>Partidos</T>
        <T apagado style={{ marginBottom: 14 }}>Equipos y canchas que buscan jugadores cerca de ti.</T>
        {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', onPress: cargar }} />}

        {mias.length > 0 && (
          <>
            <T v="subtitulo" style={e.seccion}>Tus partidos</T>
            <View style={{ gap: 10 }}>{mias.map((c) => <TarjetaConvocatoria key={c.id} c={c} />)}</View>
          </>
        )}

        <T v="subtitulo" style={e.seccion}>Buscan jugadores · hasta {radio} km</T>
        {!cerca ? (
          !error && <Cargando />
        ) : abiertas.length === 0 ? (
          <View style={[e.vacio, { backgroundColor: t.suave }]}>
            <T v="fuerte">Por ahora nadie está buscando jugadores cerca.</T>
            <T v="pequeno" apagado style={{ marginTop: 4 }}>
              Te avisamos cuando alguien abra una convocatoria. Si a tu equipo le faltan jugadores, abre tu reserva en "Mis reservas" y toca "Me faltan jugadores".
            </T>
          </View>
        ) : (
          <View style={{ gap: 10 }}>{abiertas.map((c) => <TarjetaConvocatoria key={c.id} c={c} />)}</View>
        )}
      </ScrollView>
    </Pantalla>
  );
}

const e = StyleSheet.create({
  contenido: { padding: 18, paddingTop: 4, paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' },
  seccion: { marginTop: 14, marginBottom: 10 },
  vacio: { borderRadius: 14, padding: 16 },
});
