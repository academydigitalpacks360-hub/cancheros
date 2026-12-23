import { Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold, Barlow_700Bold, useFonts } from '@expo-google-fonts/barlow';
import { BarlowCondensed_700Bold } from '@expo-google-fonts/barlow-condensed';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ProveedorModo, useModo } from '@/lib/modo';
import { useNotificaciones } from '@/lib/notificaciones';
import { ProveedorSesion, useSesion } from '@/lib/sesion';
import { useTema } from '@/lib/tema';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Navegacion() {
  const { listo, token } = useSesion();
  const t = useTema();
  const modo = useModo();
  useNotificaciones(listo && !!token);
  const [fuentesListas, errorFuentes] = useFonts({
    Barlow_400Regular, Barlow_500Medium, Barlow_600SemiBold, Barlow_700Bold, BarlowCondensed_700Bold,
  });
  const visible = listo && modo.listo && (fuentesListas || !!errorFuentes);

  useEffect(() => {
    if (visible) SplashScreen.hideAsync().catch(() => {});
  }, [visible]);

  if (!visible) return null;
  return (
    <>
      <StatusBar style={t.oscuro ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.fondo } }}>
        {/* Sin sesión solo se ve la pantalla de entrada; con sesión, el resto. */}
        <Stack.Protected guard={!token}>
          <Stack.Screen name="entrar" />
        </Stack.Protected>
        <Stack.Protected guard={!!token}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="cancha/[id]" />
          <Stack.Screen name="pagar/[id]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="confirmada/[id]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="cromo" />
          <Stack.Screen name="partido/[id]" />
          <Stack.Screen name="convocar/[id]" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function Raiz() {
  return (
    <SafeAreaProvider>
      <ProveedorSesion>
        <ProveedorModo>
          <Navegacion />
        </ProveedorModo>
      </ProveedorSesion>
    </SafeAreaProvider>
  );
}
