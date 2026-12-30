import { StyleSheet, View } from 'react-native';
import { T } from '@/components/ui';
import type { Estadisticas as Datos } from '@/lib/api';
import { useTema } from '@/lib/tema';

const asistencia = (d: Datos) => (d.asistencia_pct === null ? '—' : `${d.asistencia_pct} %`);
const fairPlay = (d: Datos) => (d.fair_play === null ? '—' : `★ ${d.fair_play}`);

/** Números del jugador con Cancheros, con el avance al siguiente nivel. */
export function Estadisticas({ d }: { d: Datos }) {
  const t = useTema();
  const items = [
    { valor: String(d.partidos), titulo: 'Partidos jugados' },
    { valor: asistencia(d), titulo: 'Asistencia' },
    { valor: fairPlay(d), titulo: `Fair play${d.calificaciones ? ` (${d.calificaciones})` : ''}` },
    { valor: d.racha_semanas ? `🔥 ${d.racha_semanas}` : '0', titulo: d.racha_semanas === 1 ? 'Semana seguida' : 'Semanas seguidas' },
  ];
  const puntos = d.puntos ?? 0;
  const meta = d.siguiente_nivel ? puntos + d.siguiente_nivel.faltan : puntos;
  return (
    <View style={[e.caja, { backgroundColor: t.tarjeta, borderColor: t.linea }]} accessibilityLabel="Tus estadísticas">
      <View style={e.grilla}>
        {items.map((x) => (
          <View key={x.titulo} style={e.item}>
            <T v="subtitulo">{x.valor}</T>
            <T v="pequeno" apagado style={{ textAlign: 'center' }}>{x.titulo}</T>
          </View>
        ))}
      </View>
      <View style={[e.barra, { backgroundColor: t.suave }]}>
        <View style={{ width: `${meta ? Math.min(100, (puntos / meta) * 100) : 100}%`, height: '100%', backgroundColor: t.naranja, borderRadius: 4 }} />
      </View>
      <T v="pequeno" apagado style={{ textAlign: 'center' }}>
        Nivel <T v="pequeno" style={{ fontWeight: '700' }}>{d.nivel_nombre}</T> · {puntos} puntos
        {d.siguiente_nivel ? ` · te faltan ${d.siguiente_nivel.faltan} para ${d.siguiente_nivel.nombre}` : ' · ¡el nivel más alto!'}
        {d.canchas > 1 ? ` · ${d.canchas} canchas distintas` : ''}
      </T>
      <T v="pequeno" apagado style={{ textAlign: 'center', marginTop: 2 }}>+10 por partido jugado · −20 si no llegas sin cancelar</T>
    </View>
  );
}

/** Versión corta, para ver a quien se postula a tu partido. */
export function EstadisticasMini({ d }: { d: Datos }) {
  const t = useTema();
  const chips = [`${d.partidos} PJ`, `Asist. ${asistencia(d)}`, `Fair play ${fairPlay(d)}`, d.nivel_nombre];
  return (
    <View style={e.chips}>
      {chips.map((c) => (
        <View key={c} style={[e.chip, { backgroundColor: t.suave }]}>
          <T v="pequeno" style={{ fontSize: 13 }}>{c}</T>
        </View>
      ))}
    </View>
  );
}

const e = StyleSheet.create({
  caja: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10, alignSelf: 'stretch' },
  grilla: { flexDirection: 'row' },
  item: { flex: 1, alignItems: 'center', gap: 2 },
  barra: { height: 8, borderRadius: 4, overflow: 'hidden' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
});
