import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SelectorPosicion } from '@/components/PerfilJugador';
import { Aviso, Boton, Campo, Cargando, Chip, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, type Posicion, type Reserva } from '@/lib/api';
import { cuando, pesos } from '@/lib/formato';
import { useTema } from '@/lib/tema';

const POR_TIPO: Record<string, number> = { F5: 10, F6: 12, F7: 14, F8: 16, F9: 18, F11: 22 };

/** "Me faltan jugadores": el capitán avisa a los jugadores cercanos desde su reserva. */
export default function Convocar() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTema();
  const [reserva, setReserva] = useState<(Reserva & { tipo_cancha?: string }) | null>(null);
  const [faltan, setFaltan] = useState(1);
  const [posicion, setPosicion] = useState<Posicion | null>(null);
  const [aporte, setAporte] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api<Reserva & { tipo_cancha?: string }>(`/reservas/${id}`)
      .then((r) => {
        setReserva(r);
        // Sugerencia: el precio de la cancha dividido entre todos los que juegan, redondeado a mil.
        const jugadores = POR_TIPO[r.tipo_cancha ?? 'F5'] ?? 10;
        setAporte(String(Math.ceil(r.precio_total / jugadores / 1000) * 1000));
      })
      .catch((e) => setError(mensajeDe(e)));
  }, [id]);

  async function enviar() {
    setEnviando(true);
    setError(null);
    try {
      const r = await api<{ id: string; notificados: number }>(`/reservas/${id}/convocatoria`, {
        method: 'POST',
        body: { faltan, posicion, aporte: Number(aporte || 0), ...(mensaje.trim() ? { mensaje: mensaje.trim() } : {}) },
      });
      router.replace({ pathname: '/partido/[id]', params: { id: r.id } });
    } catch (e) {
      setError(mensajeDe(e));
      setEnviando(false);
    }
  }

  return (
    <Pantalla>
      <View style={e.barra}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button">
          <T v="fuerte" color={t.verde}>‹ Volver</T>
        </Pressable>
      </View>
      {!reserva ? (
        error ? <View style={{ padding: 18 }}><Aviso texto={error} /></View> : <Cargando />
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={e.contenido} keyboardShouldPersistTaps="handled">
            <T v="titulo">Me faltan jugadores</T>
            <T apagado style={{ marginBottom: 18 }}>
              {reserva.complejo} · {reserva.cancha} · {cuando(reserva.inicio, reserva.fin)}. Avisamos a los jugadores cerca de la cancha y tú eliges a quién aceptar.
            </T>

            <T v="etiqueta">¿Cuántos te faltan?</T>
            <View style={e.chips}>
              {[1, 2, 3, 4, 5, 6].map((n) => <Chip key={n} texto={String(n)} activo={faltan === n} onPress={() => setFaltan(n)} />)}
            </View>

            <T v="etiqueta">¿Buscas una posición? (opcional)</T>
            <SelectorPosicion valor={posicion} alCambiar={setPosicion} />

            <Campo
              etiqueta="¿Cuánto pone cada uno?"
              valor={aporte}
              alCambiar={(v) => setAporte(v.replace(/\D/g, ''))}
              teclado="number-pad"
              max={7}
              ayuda={`Te lo pagan en efectivo o por Nequi. Sugerido: la cancha (${pesos(reserva.precio_total)}) dividida entre todos.`}
            />
            <Campo etiqueta="Mensaje (opcional)" valor={mensaje} alCambiar={setMensaje} placeholder="Ej. Nivel medio, traer camiseta oscura" max={200} />

            {error && <Aviso texto={error} />}
            <Boton titulo={`Avisar a jugadores cerca`} cargando={enviando} onPress={enviar} style={{ marginTop: 6 }} />
            <T v="pequeno" apagado style={{ marginTop: 10, textAlign: 'center' }}>
              Verás el cromo y las estadísticas de quien se postule. Al aceptarlo, podrán escribirse por WhatsApp.
            </T>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </Pantalla>
  );
}

const e = StyleSheet.create({
  barra: { paddingHorizontal: 18, paddingVertical: 10 },
  contenido: { padding: 18, paddingTop: 0, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6, marginBottom: 16 },
});
