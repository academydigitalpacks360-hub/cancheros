import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { POSICIONES } from '@/components/Cromo';
import { T } from '@/components/ui';
import type { Posicion } from '@/lib/api';
import { fuentes, useTema } from '@/lib/tema';

/** Elegir posición: Arquero, Defensa, Mediocampista o Delantero. Tocar la elegida la quita. */
export function SelectorPosicion({ valor, alCambiar }: { valor: Posicion | null; alCambiar: (p: Posicion | null) => void }) {
  const t = useTema();
  return (
    <View style={e.posiciones} accessibilityRole="radiogroup" accessibilityLabel="Posición en la que juegas">
      {(Object.keys(POSICIONES) as Posicion[]).map((p) => {
        const activa = valor === p;
        const info = POSICIONES[p];
        return (
          <Pressable
            key={p}
            accessibilityRole="radio"
            accessibilityState={{ checked: activa }}
            accessibilityLabel={info.nombre}
            onPress={() => alCambiar(activa ? null : p)}
            style={[e.posicion, { borderColor: activa ? info.color : t.linea, backgroundColor: activa ? info.color : t.tarjeta }]}>
            <T v="fuerte" color={activa ? '#fff' : t.tinta} style={{ fontSize: 15 }}>{info.corto}</T>
            <T v="pequeno" color={activa ? '#fff' : t.apagado} style={{ fontSize: 12 }}>{info.nombre}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Número de camiseta, de 0 a 99. Vacío = sin número. */
export function CampoNumero({ valor, alCambiar }: { valor: string; alCambiar: (v: string) => void }) {
  const t = useTema();
  return (
    <TextInput
      value={valor}
      onChangeText={(v) => alCambiar(v.replace(/\D/g, '').slice(0, 2))}
      placeholder="Ej. 10"
      placeholderTextColor={t.apagado}
      keyboardType="number-pad"
      maxLength={2}
      accessibilityLabel="Número de camiseta"
      style={[e.numero, { backgroundColor: t.tarjeta, borderColor: t.linea, color: t.tinta }]}
    />
  );
}

/** Convierte lo escrito en el campo de número al valor que guarda la API. */
export const numeroDe = (v: string) => (v === '' ? null : Number(v));

const e = StyleSheet.create({
  posiciones: { flexDirection: 'row', gap: 6, marginTop: 6, marginBottom: 16 },
  posicion: { flex: 1, minHeight: 56, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  numero: { width: 110, minHeight: 52, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 14, fontSize: 22, fontFamily: fuentes.negrita, marginTop: 6, marginBottom: 16, textAlign: 'center' },
});
