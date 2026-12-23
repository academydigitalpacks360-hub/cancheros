import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { Aviso, Boton, Cargando, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, type EstadoReserva, type Reserva } from '@/lib/api';
import { cuando, pesos } from '@/lib/formato';
import { useTema, type Tema } from '@/lib/tema';

const ETIQUETA: Record<EstadoReserva, string> = {
  pendiente_pago: 'Sin pagar',
  confirmada: 'Confirmada',
  cancelada: 'Cancelada',
  expirada: 'Vencida',
  completada: 'Jugado',
  no_show: 'No asistió',
};

const colorEstado = (t: Tema, e: EstadoReserva) =>
  e === 'confirmada' ? { fondo: t.verde, tinta: t.blanco } : e === 'pendiente_pago' ? { fondo: t.avisoFondo, tinta: t.avisoTinta } : { fondo: t.suave, tinta: t.apagado };

/** Próximos partidos e historial, con cancelación. */
export default function MisReservas() {
  const [reservas, setReservas] = useState<Reserva[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);
  const t = useTema();

  const cargar = useCallback(async () => {
    setError(null);
    try {
      setReservas((await api<{ reservas: Reserva[] }>('/me/reservas')).reservas);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, []);

  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  const ahora = Date.now();
  const proximas = (reservas ?? [])
    .filter((r) => new Date(r.fin).getTime() > ahora && (r.estado === 'confirmada' || r.estado === 'pendiente_pago'))
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  const anteriores = (reservas ?? []).filter((r) => !proximas.includes(r));

  return (
    <Pantalla>
      {!reservas && !error ? (
        <Cargando />
      ) : (
        <SectionList
          sections={[
            { titulo: 'Próximos partidos', data: proximas },
            ...(anteriores.length ? [{ titulo: 'Historial', data: anteriores }] : []),
          ]}
          keyExtractor={(r) => r.id}
          contentContainerStyle={e.lista}
          stickySectionHeadersEnabled={false}
          refreshControl={<RefreshControl refreshing={refrescando} tintColor={t.verde} onRefresh={async () => { setRefrescando(true); await cargar(); setRefrescando(false); }} />}
          ListHeaderComponent={
            <View>
              <T v="titulo" style={{ marginTop: 8 }}>Mis reservas</T>
              {error && <Aviso texto={error} accion={{ titulo: 'Reintentar', onPress: cargar }} />}
              {aviso && <Aviso tipo="info" texto={aviso} accion={{ titulo: 'OK', onPress: () => setAviso(null) }} />}
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View>
              <T v="subtitulo" style={{ marginTop: 18, marginBottom: 8 }}>{section.titulo}</T>
              {section.data.length === 0 && (
                <View style={[e.vacio, { backgroundColor: t.suave }]}>
                  <T v="fuerte">Aún no tienes partidos</T>
                  <T v="pequeno" apagado style={{ marginBottom: 12 }}>Busca una cancha y apártala en dos toques.</T>
                  <Boton titulo="Buscar cancha" onPress={() => router.navigate('/')} />
                </View>
              )}
            </View>
          )}
          renderItem={({ item }) => <TarjetaReserva r={item} alCambiar={(m) => { setAviso(m); void cargar(); }} />}
        />
      )}
    </Pantalla>
  );
}

function TarjetaReserva({ r, alCambiar }: { r: Reserva; alCambiar: (mensaje: string) => void }) {
  const t = useTema();
  const [confirmar, setConfirmar] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const c = colorEstado(t, r.estado);
  const futura = new Date(r.inicio).getTime() > Date.now();
  const activa = r.estado === 'confirmada' || r.estado === 'pendiente_pago';

  async function cancelar() {
    setCargando(true);
    setError(null);
    try {
      const res = await api<{ mensaje: string }>(`/reservas/${r.id}/cancelar`, { method: 'POST' });
      alCambiar(res.mensaje);
    } catch (e) {
      setError(mensajeDe(e));
      setCargando(false);
    }
  }

  return (
    <View style={[e.tarjeta, { backgroundColor: t.tarjeta, borderColor: t.linea }]}>
      <View style={e.cabeza}>
        <T v="fuerte" style={{ flex: 1 }} numberOfLines={1}>{r.complejo} · {r.cancha}</T>
        <View style={[e.estado, { backgroundColor: c.fondo }]}><T v="etiqueta" color={c.tinta} style={{ fontSize: 13 }}>{ETIQUETA[r.estado]}</T></View>
      </View>
      <T>{cuando(r.inicio, r.fin)}</T>
      <T v="pequeno" apagado>
        Código {r.codigo} · pagado {pesos(r.pagado)}{r.estado === 'confirmada' && r.saldo > 0 ? ` · por pagar en la cancha ${pesos(r.saldo)}` : ''}
      </T>
      {r.estado === 'pendiente_pago' && futura && (
        <Boton titulo="Terminar el pago" onPress={() => router.push({ pathname: '/pagar/[id]', params: { id: r.id } })} style={{ marginTop: 10 }} />
      )}
      {r.estado === 'confirmada' && futura && (
        <Boton
          titulo={r.convocatoria_id ? '👥 Ver mi convocatoria' : '👥 Me faltan jugadores'}
          onPress={() => r.convocatoria_id
            ? router.push({ pathname: '/partido/[id]', params: { id: r.convocatoria_id } })
            : router.push({ pathname: '/convocar/[id]', params: { id: r.id } })}
          style={{ marginTop: 10 }}
        />
      )}
      {error && <Aviso texto={error} />}
      {activa && futura && (
        confirmar ? (
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Boton titulo="No, volver" variante="secundario" onPress={() => setConfirmar(false)} style={{ flex: 1 }} />
            <Boton titulo="Sí, cancelar" variante="peligro" onPress={cancelar} cargando={cargando} style={{ flex: 1 }} />
          </View>
        ) : (
          <Boton titulo="Cancelar reserva" variante="secundario" onPress={() => setConfirmar(true)} style={{ marginTop: 10 }} />
        )
      )}
    </View>
  );
}

const e = StyleSheet.create({
  lista: { padding: 18, paddingTop: 4, gap: 10, maxWidth: 640, width: '100%', alignSelf: 'center' },
  tarjeta: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 2 },
  cabeza: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  estado: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
  vacio: { borderRadius: 16, padding: 18, gap: 2 },
});
