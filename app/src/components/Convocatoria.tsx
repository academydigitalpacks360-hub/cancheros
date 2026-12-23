import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { POSICIONES } from '@/components/Cromo';
import { T } from '@/components/ui';
import { urlApi, type Convocatoria, type JugadorMini } from '@/lib/api';
import { cuando, pesos, tipoLargo } from '@/lib/formato';
import { useTema } from '@/lib/tema';

/** Foto redonda del cromo (o la inicial si no tiene foto). */
export function Avatar({ j, tam = 40 }: { j: Pick<JugadorMini, 'nombre' | 'foto_url' | 'posicion'>; tam?: number }) {
  const color = j.posicion ? POSICIONES[j.posicion].color : '#4c6656';
  return (
    <View style={{ width: tam, height: tam, borderRadius: tam / 2, backgroundColor: color, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: color }}>
      {j.foto_url ? (
        <Image source={{ uri: urlApi(j.foto_url) }} style={{ width: tam, height: tam }} contentFit="cover" contentPosition="top" />
      ) : (
        <T v="fuerte" color="#fff" style={{ fontSize: tam * 0.42 }}>{(j.nombre || '?').slice(0, 1).toUpperCase()}</T>
      )}
    </View>
  );
}

const ETIQUETA_ESTADO: Record<string, string> = {
  pendiente: 'Esperando al capitán',
  aceptado: '✓ Estás dentro',
  rechazado: 'No quedaste',
  creador: 'Tu convocatoria',
};

/** Tarjeta de un partido que necesita jugadores. */
export function TarjetaConvocatoria({ c }: { c: Convocatoria }) {
  const t = useTema();
  const faltan = Math.max(0, c.cupos - c.aceptados);
  const deComplejo = c.tipo === 'complejo';
  const estado = c.mi_estado && ETIQUETA_ESTADO[c.mi_estado];
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/partido/[id]', params: { id: c.id } })}
      accessibilityRole="button"
      style={({ pressed }) => [e.tarjeta, { backgroundColor: t.tarjeta, borderColor: deComplejo ? t.naranja : t.linea, opacity: pressed ? 0.85 : 1 }]}>
      <View style={e.cabeza}>
        <View style={[e.tipo, { backgroundColor: deComplejo ? t.avisoFondo : t.suave }]}>
          <T v="etiqueta" color={deComplejo ? t.avisoTinta : t.tinta} style={{ fontSize: 13 }}>{deComplejo ? '🏟️ Partido abierto' : '⚽ Faltan jugadores'}</T>
        </View>
        {c.km !== undefined && <T v="pequeno" apagado>{c.km} km</T>}
      </View>
      <T v="fuerte" numberOfLines={1}>{c.complejo} · {c.cancha}</T>
      <T v="pequeno" apagado>{cuando(c.inicio, c.fin)} · {tipoLargo(c.tipo_cancha)}</T>
      <View style={e.pie}>
        {!deComplejo && <Avatar j={c.creador} tam={34} />}
        <View style={{ flex: 1 }}>
          <T v="fuerte" color={faltan ? t.naranjaTexto : t.verde}>
            {c.estado === 'cerrada' ? 'Cancelado' : faltan ? `${deComplejo ? 'Quedan' : 'Faltan'} ${faltan} de ${c.cupos}` : 'Completo'}
            {c.posicion ? ` · ${POSICIONES[c.posicion].nombre.toLowerCase()}` : ''}
          </T>
          <T v="pequeno" apagado>{c.aporte ? `${pesos(c.aporte)} por jugador` : 'Sin costo'}{!deComplejo ? ` · ${c.creador.nombre || 'Capitán'}` : ''}</T>
        </View>
        {estado && (
          <View style={[e.estado, { backgroundColor: c.mi_estado === 'aceptado' || c.mi_estado === 'creador' ? t.verde : t.suave }]}>
            <T v="pequeno" color={c.mi_estado === 'aceptado' || c.mi_estado === 'creador' ? t.blanco : t.tinta} style={{ fontSize: 12 }}>{estado}</T>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const e = StyleSheet.create({
  tarjeta: { borderRadius: 16, borderWidth: 1.5, padding: 14, gap: 4 },
  cabeza: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  tipo: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  pie: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  estado: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
});
