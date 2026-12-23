import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { urlApi } from '@/lib/api';

/** Fotos de la cancha para deslizar de lado, con puntos que dicen en cuál vas. */
export function Galeria({ fotos, ancho, alto }: { fotos: string[]; ancho: number; alto: number }) {
  const [actual, setActual] = useState(0);
  return (
    <View style={{ width: ancho, height: alto }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={(ev) => setActual(Math.round(ev.nativeEvent.contentOffset.x / ancho))}
        scrollEventThrottle={32}
        accessibilityLabel={`Fotos de la cancha, ${fotos.length}`}>
        {fotos.map((f, i) => (
          <Image key={f} source={{ uri: urlApi(f) }} style={{ width: ancho, height: alto }} contentFit="cover" transition={150} accessibilityLabel={`Foto ${i + 1} de ${fotos.length}`} />
        ))}
      </ScrollView>
      {fotos.length > 1 && (
        <View style={e.puntos} pointerEvents="none">
          {fotos.map((f, i) => <View key={f} style={[e.punto, { opacity: i === actual ? 1 : 0.5, width: i === actual ? 18 : 7 }]} />)}
        </View>
      )}
    </View>
  );
}

const e = StyleSheet.create({
  puntos: { position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  punto: { height: 7, borderRadius: 4, backgroundColor: '#fff' },
});
