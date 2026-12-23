import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { api } from './api';

// Con la app abierta, el aviso también se muestra arriba.
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/**
 * Pide permiso y registra este celular para recibir avisos (convocatorias, relámpagos, reservas).
 * Si Firebase aún no está configurado en el build, falla en silencio: la app sigue igual.
 */
async function registrar() {
  if (Platform.OS === 'web' || !Device.isDevice) return;
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Partidos y reservas',
        importance: Notifications.AndroidImportance.HIGH,
        lightColor: '#13803f',
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api('/me/dispositivos', { method: 'POST', body: { token: data, plataforma: Platform.OS } });
  } catch {
    // Sin Firebase o sin internet: se intenta de nuevo la próxima vez que abra la app.
  }
}

/** Con sesión: registra el celular y, al tocar un aviso, abre la pantalla que trae (por ejemplo /partido/ID). */
export function useNotificaciones(conSesion: boolean) {
  const respuesta = Notifications.useLastNotificationResponse();
  const atendida = useRef<string | null>(null);

  useEffect(() => {
    if (conSesion) void registrar();
  }, [conSesion]);

  useEffect(() => {
    const id = respuesta?.notification.request.identifier;
    const url = respuesta?.notification.request.content.data?.url;
    if (!conSesion || !id || atendida.current === id) return;
    atendida.current = id;
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
    Notifications.clearLastNotificationResponse();
  }, [respuesta, conSesion]);
}
