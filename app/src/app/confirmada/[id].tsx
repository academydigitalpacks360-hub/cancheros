import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Aviso, Boton, Cargando, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, type Reserva } from '@/lib/api';
import { cuando, pesos } from '@/lib/formato';
import { APP_NOMBRE, useTema } from '@/lib/tema';

/** Reserva confirmada: código para mostrar en la cancha e invitación al equipo. */
export default function Confirmada() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTema();
  const [r, setR] = useState<Reserva | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Reserva>(`/reservas/${id}`).then(setR, (e) => setError(mensajeDe(e)));
  }, [id]);

  const invitar = () =>
    r &&
    Share.share({
      message: `¡Tenemos partido! ${r.complejo} · ${r.cancha}, ${cuando(r.inicio, r.fin)}${r.direccion ? ` (${r.direccion})` : ''}. Reservado con ${APP_NOMBRE}, código ${r.codigo}.`,
    }).catch(() => {});

  return (
    <Pantalla bordes={['top', 'bottom']}>
      {!r ? (
        error ? <View style={{ padding: 18 }}><Aviso texto={error} /></View> : <Cargando />
      ) : (
        <ScrollView contentContainerStyle={e.contenido}>
          <View style={{ alignItems: 'center', marginTop: 20 }}>
            <Svg width={88} height={88} viewBox="0 0 84 84">
              <Circle cx={42} cy={42} r={40} fill={t.verde} />
              <Path d="M25 43l11 11 23-24" fill="none" stroke="#fff" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            <T v="titulo" style={{ marginTop: 14, textAlign: 'center' }}>{r.pagado > 0 ? '¡Cancha apartada!' : '¡Cancha reservada!'}</T>
            <T apagado style={{ textAlign: 'center' }}>{r.complejo} · {r.cancha}</T>
            <T v="fuerte" style={{ textAlign: 'center' }}>{cuando(r.inicio, r.fin)}</T>
          </View>
          <View style={[e.codigo, { backgroundColor: t.suave }]}>
            <T v="pequeno" apagado>Muestra este código al llegar</T>
            <T v="titulo" style={{ letterSpacing: 2 }}>{r.codigo}</T>
          </View>
          <T apagado style={{ textAlign: 'center', marginBottom: 20 }}>
            {r.pagado > 0
              ? `Pagaste ${pesos(r.pagado)}.${r.saldo > 0 ? ` Quedan ${pesos(r.saldo)} por pagar en la cancha.` : ''}`
              : `Pagas ${pesos(r.precio_total)} directamente en la cancha.`}
          </T>
          {r.pagado === 0 && (
            <View style={[e.codigo, { backgroundColor: t.avisoFondo, marginTop: 0 }]}>
              <T v="pequeno" color={t.avisoTinta} style={{ textAlign: 'center' }}>
                ⚽ Cada partido que juegas te suma 10 puntos. Si no puedes ir, cancela en Mis reservas: faltar sin avisar te resta 20.
              </T>
            </View>
          )}
          <Boton titulo="Invitar a mi equipo" onPress={invitar} />
          <Boton titulo="Ver mis reservas" variante="secundario" onPress={() => router.replace('/reservas')} style={{ marginTop: 10 }} />
        </ScrollView>
      )}
    </Pantalla>
  );
}

const e = StyleSheet.create({
  contenido: { padding: 20, maxWidth: 480, width: '100%', alignSelf: 'center' },
  codigo: { borderRadius: 14, padding: 14, alignItems: 'center', marginVertical: 18 },
});
