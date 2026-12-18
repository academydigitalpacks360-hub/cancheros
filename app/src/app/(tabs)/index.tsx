import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { DibujoCancha } from '@/components/Cancha';
import { Aviso, Cargando, Chip, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, type CanchaResumen, type TipoCancha } from '@/lib/api';
import { hora, pesos } from '@/lib/formato';
import { useTema } from '@/lib/tema';
import { useUbicacion } from '@/lib/ubicacion';

const TIPOS: (TipoCancha | 'todas')[] = ['todas', 'F5', 'F7', 'F8'];

/** Buscar canchas cerca, con filtro por tipo y el modo "Jugar ya". */
export default function Explorar() {
  const t = useTema();
  const ubicacion = useUbicacion();
  const [tipo, setTipo] = useState<TipoCancha | 'todas'>('todas');
  const [ahora, setAhora] = useState(false);
  const [canchas, setCanchas] = useState<CanchaResumen[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  const cargar = useCallback(async () => {
    if (!ubicacion) return;
    setError(null);
    try {
      const q = new URLSearchParams({ lat: String(ubicacion.lat), lng: String(ubicacion.lng), radio_km: '15', ahora: String(ahora) });
      if (tipo !== 'todas') q.set('tipo', tipo);
      const r = await api<{ canchas: CanchaResumen[] }>(`/canchas?${q}`);
      setCanchas(r.canchas);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [ubicacion, tipo, ahora]);

  // Se recarga cada vez que se vuelve a esta pantalla (por ejemplo, después de reservar).
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  const encabezado = (
    <View style={{ paddingBottom: 6 }}>
      <T v="titulo" style={{ marginTop: 8 }}>¿Dónde jugamos hoy?</T>
      <T apagado v="pequeno">{ubicacion?.real === false ? 'Cerca del norte de Bogotá · activa tu ubicación para ver lo más cercano' : 'Cerca de ti'}</T>
      <View style={e.chips}>
        {TIPOS.map((x) => (
          <Chip key={x} texto={x === 'todas' ? 'Todas' : `Fútbol ${x.slice(1)}`} activo={tipo === x} onPress={() => { setTipo(x); setCanchas(null); }} />
        ))}
      </View>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: ahora }}
        onPress={() => { setAhora(!ahora); setCanchas(null); }}
        style={[e.ya, { borderColor: t.naranja, backgroundColor: ahora ? t.naranja : 'transparent' }]}>
        <T v="fuerte" color={ahora ? t.blanco : t.naranjaTexto}>Jugar ya</T>
        <T v="pequeno" color={ahora ? t.blanco : t.naranjaTexto}>libres en las próximas 3 horas</T>
      </Pressable>
      {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', onPress: cargar }} />}
    </View>
  );

  return (
    <Pantalla>
      {!canchas && !error ? (
        <View style={e.lista}>{encabezado}<Cargando /></View>
      ) : (
        <FlatList
          data={canchas ?? []}
          keyExtractor={(c) => c.id}
          contentContainerStyle={e.lista}
          ListHeaderComponent={encabezado}
          refreshControl={<RefreshControl refreshing={refrescando} tintColor={t.verde} onRefresh={async () => { setRefrescando(true); await cargar(); setRefrescando(false); }} />}
          ListEmptyComponent={
            !error ? (
              <View style={[e.vacio, { backgroundColor: t.suave }]}>
                <T v="fuerte">{ahora ? 'No hay canchas libres en las próximas 3 horas' : 'No encontramos canchas con ese filtro'}</T>
                <T apagado v="pequeno">Prueba con otro tipo de cancha o más tarde.</T>
              </View>
            ) : undefined
          }
          renderItem={({ item: c }) => <TarjetaCancha c={c} />}
        />
      )}
    </Pantalla>
  );
}

function TarjetaCancha({ c }: { c: CanchaResumen }) {
  const t = useTema();
  const libres = c.franjas.slice(0, 4);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${c.complejo}, ${c.nombre}`}
      onPress={() => router.push({ pathname: '/cancha/[id]', params: { id: c.id } })}
      style={({ pressed }) => [e.tarjeta, { backgroundColor: t.tarjeta, borderColor: t.linea, opacity: pressed ? 0.85 : 1 }]}>
      <View style={e.mini}><DibujoCancha tipo={c.tipo} ancho={104} alto={72} /></View>
      <View style={{ flex: 1 }}>
        <T v="fuerte" numberOfLines={1}>{c.complejo} · {c.nombre}</T>
        <T v="pequeno" apagado>
          {c.km} km{c.calificacion ? ` · ${c.calificacion} ★` : ''} · {c.techada ? 'Techada' : 'Al aire libre'}
        </T>
        <T v="fuerte" style={{ fontSize: 15, marginTop: 2 }}>{pesos(c.precio_hora)} / hora</T>
        {c.franjas.some((f) => f.relampago) && (
          <T v="etiqueta" color={t.naranjaTexto} style={{ fontSize: 13, marginTop: 2 }}>Hay horarios con descuento relámpago</T>
        )}
        <View style={e.franjas}>
          {libres.length ? (
            libres.map((f) => (
              <View key={f.inicio} style={[e.franja, { backgroundColor: f.relampago ? t.naranja : t.suave }]}>
                <T v="etiqueta" color={f.relampago ? t.blanco : t.tinta} style={{ fontSize: 13 }}>
                  {hora(f.inicio)}
                </T>
              </View>
            ))
          ) : (
            <T v="pequeno" apagado>Sin horarios libres hoy</T>
          )}
        </View>
      </View>
    </Pressable>
  );
}

const e = StyleSheet.create({
  lista: { padding: 18, paddingTop: 4, gap: 10, maxWidth: 640, width: '100%', alignSelf: 'center', flexGrow: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14, marginBottom: 10 },
  ya: { minHeight: 52, borderRadius: 14, borderWidth: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, marginBottom: 8 },
  tarjeta: { flexDirection: 'row', gap: 12, padding: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  mini: { width: 104, height: 72, borderRadius: 10, overflow: 'hidden' },
  franjas: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  franja: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  vacio: { borderRadius: 16, padding: 18, gap: 4 },
});
