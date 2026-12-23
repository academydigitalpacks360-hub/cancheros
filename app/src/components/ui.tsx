import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { fuentes, useTema } from '@/lib/tema';

type Variante = 'titulo' | 'subtitulo' | 'cuerpo' | 'fuerte' | 'pequeno' | 'etiqueta';

const estilosTexto: Record<Variante, TextStyle> = {
  titulo: { fontFamily: fuentes.titulo, fontSize: 32, lineHeight: 34 },
  subtitulo: { fontFamily: fuentes.titulo, fontSize: 22, lineHeight: 25 },
  cuerpo: { fontFamily: fuentes.normal, fontSize: 16, lineHeight: 23 },
  fuerte: { fontFamily: fuentes.negrita, fontSize: 16, lineHeight: 22 },
  pequeno: { fontFamily: fuentes.normal, fontSize: 14, lineHeight: 19 },
  etiqueta: { fontFamily: fuentes.semi, fontSize: 14, lineHeight: 18 },
};

export function T({ v = 'cuerpo', apagado, color, style, children, ...p }: {
  v?: Variante;
  apagado?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
  children: ReactNode;
  numberOfLines?: number;
  onPress?: () => void;
}) {
  const t = useTema();
  return (
    <Text {...p} style={[estilosTexto[v], { color: color ?? (apagado ? t.apagado : t.tinta) }, style]}>
      {children}
    </Text>
  );
}

export function Pantalla({ children, bordes = ['top'], style }: { children: ReactNode; bordes?: Edge[]; style?: StyleProp<ViewStyle> }) {
  const t = useTema();
  return (
    <SafeAreaView edges={bordes} style={[{ flex: 1, backgroundColor: t.fondo }, style]}>
      {children}
    </SafeAreaView>
  );
}

export function Boton({ titulo, onPress, variante = 'principal', deshabilitado, cargando, style }: {
  titulo: string;
  onPress: () => void;
  variante?: 'principal' | 'secundario' | 'peligro';
  deshabilitado?: boolean;
  cargando?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useTema();
  const fondo = variante === 'principal' ? t.naranja : variante === 'peligro' ? t.errorFondo : t.suave;
  const tinta = variante === 'principal' ? t.blanco : variante === 'peligro' ? t.errorTinta : t.tinta;
  const off = deshabilitado || cargando;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [e.boton, { backgroundColor: fondo, opacity: deshabilitado ? 0.45 : pressed ? 0.85 : 1 }, style]}>
      {cargando ? <ActivityIndicator color={tinta} /> : <T v="fuerte" color={tinta} style={{ fontSize: 17 }}>{titulo}</T>}
    </Pressable>
  );
}

export function Chip({ texto, activo, onPress }: { texto: string; activo?: boolean; onPress: () => void }) {
  const t = useTema();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!activo }}
      onPress={onPress}
      style={[e.chip, { backgroundColor: activo ? t.tinta : t.suave }]}>
      <T v="etiqueta" color={activo ? t.tarjeta : t.tinta} style={{ fontSize: 15 }}>{texto}</T>
    </Pressable>
  );
}

export function Aviso({ texto, tipo = 'error', accion }: { texto: string; tipo?: 'error' | 'info'; accion?: { titulo: string; onPress: () => void } }) {
  const t = useTema();
  return (
    <View style={[e.aviso, { backgroundColor: tipo === 'error' ? t.errorFondo : t.avisoFondo }]}>
      <T v="pequeno" color={tipo === 'error' ? t.errorTinta : t.avisoTinta} style={{ flex: 1 }}>{texto}</T>
      {accion && (
        <Pressable onPress={accion.onPress} hitSlop={10}>
          <T v="etiqueta" color={tipo === 'error' ? t.errorTinta : t.avisoTinta}>{accion.titulo}</T>
        </Pressable>
      )}
    </View>
  );
}

export function Cargando() {
  const t = useTema();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 }}>
      <ActivityIndicator color={t.verde} size="large" />
    </View>
  );
}

export function Fila({ izq, der }: { izq: string; der: string }) {
  const t = useTema();
  return (
    <View style={[e.fila, { borderBottomColor: t.linea }]}>
      <T>{izq}</T>
      <T v="fuerte" style={{ flex: 1, textAlign: 'right' }}>{der}</T>
    </View>
  );
}

/** Campo de texto con su etiqueta. */
export function Campo({ etiqueta, valor, alCambiar, placeholder, teclado, max, ayuda }: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  placeholder?: string;
  teclado?: KeyboardTypeOptions;
  max?: number;
  ayuda?: string;
}) {
  const t = useTema();
  return (
    <View style={{ marginBottom: 14 }}>
      <T v="etiqueta">{etiqueta}</T>
      <TextInput
        value={valor}
        onChangeText={alCambiar}
        placeholder={placeholder}
        placeholderTextColor={t.apagado}
        keyboardType={teclado}
        maxLength={max}
        accessibilityLabel={etiqueta}
        style={[e.entrada, { backgroundColor: t.tarjeta, borderColor: t.linea, color: t.tinta }]}
      />
      {ayuda && <T v="pequeno" apagado style={{ marginTop: 4 }}>{ayuda}</T>}
    </View>
  );
}

const e = StyleSheet.create({
  entrada: { minHeight: 50, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 14, fontSize: 17, fontFamily: fuentes.media, marginTop: 6 },
  boton: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  chip: { minHeight: 40, paddingHorizontal: 16, borderRadius: 999, justifyContent: 'center' },
  aviso: { borderRadius: 12, padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center', marginVertical: 8 },
  fila: { flexDirection: 'row', gap: 10, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
});
