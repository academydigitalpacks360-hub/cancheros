import { Tabs } from 'expo-router/js-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useModo } from '@/lib/modo';
import { fuentes, useTema } from '@/lib/tema';

const Icono = {
  explorar: (c: string) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2}>
      <Circle cx={11} cy={11} r={7} />
      <Path d="m20 20-4-4" />
    </Svg>
  ),
  reservas: (c: string) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2}>
      <Rect x={3} y={5} width={18} height={16} rx={2} />
      <Path d="M3 10h18M8 3v4M16 3v4" />
    </Svg>
  ),
  partidos: (c: string) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2}>
      <Circle cx={9} cy={8} r={3.2} />
      <Path d="M3 20c.8-3.4 3.2-5.4 6-5.4s5.2 2 6 5.4" />
      <Path d="M18 8v6M15 11h6" />
    </Svg>
  ),
  agenda: (c: string) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2}>
      <Rect x={3} y={4} width={18} height={16} rx={2} />
      <Path d="M3 9h18M8 13h3M13 13h3M8 16.5h3" />
    </Svg>
  ),
  cuenta: (c: string) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={2}>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
    </Svg>
  ),
};

export default function Pestanas() {
  const t = useTema();
  const insets = useSafeAreaInsets();
  const { modo } = useModo();
  const jugador = modo === 'jugador';
  // Cada modo ve sus pestañas; las del otro quedan ocultas (href: null).
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: t.verde,
        tabBarInactiveTintColor: t.apagado,
        tabBarStyle: { backgroundColor: t.tarjeta, borderTopColor: t.linea, height: 62 + insets.bottom, paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: fuentes.semi, fontSize: 12, lineHeight: 16 },
        sceneStyle: { backgroundColor: t.fondo },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Explorar', href: jugador ? undefined : null, tabBarIcon: ({ color }) => Icono.explorar(String(color)) }} />
      <Tabs.Screen name="partidos" options={{ title: 'Partidos', href: jugador ? undefined : null, tabBarIcon: ({ color }) => Icono.partidos(String(color)) }} />
      <Tabs.Screen name="reservas" options={{ title: 'Mis reservas', href: jugador ? undefined : null, tabBarIcon: ({ color }) => Icono.reservas(String(color)) }} />
      <Tabs.Screen name="agenda" options={{ title: 'Mi complejo', href: jugador ? null : undefined, tabBarIcon: ({ color }) => Icono.agenda(String(color)) }} />
      <Tabs.Screen name="cuenta" options={{ title: 'Cuenta', tabBarIcon: ({ color }) => Icono.cuenta(String(color)) }} />
    </Tabs>
  );
}
