import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { DibujoCancha } from '@/components/Cancha';
import { Aviso, Cargando, Chip, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, urlApi, type CanchaResumen, type TipoCancha } from '@/lib/api';
import { hora, pesos } from '@/lib/formato';
import { useModo } from '@/lib/modo';
import { preferencia } from '@/lib/preferencias';
import { useTema } from '@/lib/tema';
import { useUbicacion } from '@/lib/ubicacion';

const TIPOS: (TipoCancha | 'todas')[] = ['todas', 'F5', 'F7', 'F8'];
/** Distancias que puede elegir el jugador (la API acepta hasta 50 km). */
const DISTANCIAS = [2, 5, 10, 15, 25, 50];
const CLAVE_DISTANCIA = 'cancheros.distancia';

/** Buscar canchas cerca, con filtro por tipo y el modo "Jugar ya". */
/** En modo dueño, la app abre directo en la agenda del complejo. */
export default function Inicio() {
  const { modo } = useModo();
  return modo === 'dueno' ? <Redirect href="/agenda" /> : <Explorar />;
}

function Explorar() {
  const t = useTema();
  const ubicacion = useUbicacion();
  const [tipo, setTipo] = useState<TipoCancha | 'todas'>('todas');
  const [ahora, setAhora] = useState(false);
  const [km, setKm] = useState(15);
  const [canchas, setCanchas] = useState<CanchaResumen[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);

  // Recuerda la última distancia que eligió el jugador.
  useEffect(() => {
    void preferencia.leer(CLAVE_DISTANCIA).then((v) => {
      const n = Number(v);
      if (DISTANCIAS.includes(n)) setKm(n);
    });
  }, []);

  const elegirKm = (n: number) => {
    if (n === km) return;
    setKm(n);
    setCanchas(null);
    void preferencia.guardar(CLAVE_DISTANCIA, String(n));
  };
  const masLejos = DISTANCIAS.find((d) => d > km);

  const cargar = useCallback(async () => {
    if (!ubicacion) return;
    setError(null);
    try {
      const q = new URLSearchParams({ lat: String(ubicacion.lat), lng: String(ubicacion.lng), radio_km: String(km), ahora: String(ahora) });
      if (tipo !== 'todas') q.set('tipo', tipo);
      const r = await api<{ canchas: CanchaResumen[] }>(`/canchas?${q}`);
      setCanchas(r.canchas);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [ubicacion, tipo, ahora, km]);

  // Se recarga cada vez que se vuelve a esta pantalla (por ejemplo, después de reservar).
  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  const encabezado = (
    <View style={{ paddingBottom: 6 }}>
      <T v="titulo" style={{ marginTop: 8 }}>¿Dónde jugamos hoy?</T>
      <T apagado v="pequeno">{ubicacion?.real === false ? `Cerca del norte de Bogotá, hasta ${km} km · activa tu ubicación para ver lo más cercano` : `Cerca de ti, hasta ${km} km`}</T>
      <View style={e.chips}>
        {TIPOS.map((x) => (
          <Chip key={x} texto={x === 'todas' ? 'Todas' : `Fútbol ${x.slice(1)}`} activo={tipo === x} onPress={() => { setTipo(x); setCanchas(null); }} />
        ))}
      </View>
      <T v="fuerte" style={{ fontSize: 15, marginBottom: 6 }}>¿Qué tan lejos?</T>
      <View style={[e.distancias, { backgroundColor: t.suave }]} accessibilityRole="radiogroup" accessibilityLabel="Distancia máxima">
        {DISTANCIAS.map((d) => (
          <Pressable
            key={d}
            accessibilityRole="radio"
            accessibilityState={{ checked: km === d }}
            accessibilityLabel={`Hasta ${d} kilómetros`}
            onPress={() => elegirKm(d)}
            style={[e.distancia, km === d && { backgroundColor: t.verde }]}>
            <T v="etiqueta" color={km === d ? t.blanco : t.tinta} style={{ fontSize: 15 }}>{d} km</T>
          </Pressable>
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
                <T apagado v="pequeno">
                  {masLejos ? `No hay a menos de ${km} km. Busca más lejos o prueba otro tipo de cancha.` : 'Prueba con otro tipo de cancha o más tarde.'}
                </T>
                {masLejos && (
                  <Pressable accessibilityRole="button" onPress={() => elegirKm(masLejos)} style={e.buscarLejos}>
                    <T v="fuerte" color={t.verde}>Buscar hasta {masLejos} km</T>
                  </Pressable>
                )}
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
      <View style={e.mini}>
        {c.fotos?.length ? (
          <Image source={{ uri: urlApi(c.fotos[0]) }} style={{ width: 104, height: 72 }} contentFit="cover" transition={150} />
        ) : (
          <DibujoCancha tipo={c.tipo} ancho={104} alto={72} />
        )}
      </View>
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
  distancias: { flexDirection: 'row', borderRadius: 12, padding: 3, marginBottom: 12 },
  distancia: { flex: 1, minHeight: 44, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  buscarLejos: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14, marginBottom: 10 },
  ya: { minHeight: 52, borderRadius: 14, borderWidth: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, marginBottom: 8 },
  tarjeta: { flexDirection: 'row', gap: 12, padding: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  mini: { width: 104, height: 72, borderRadius: 10, overflow: 'hidden' },
  franjas: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 },
  franja: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  vacio: { borderRadius: 16, padding: 18, gap: 4 },
});
