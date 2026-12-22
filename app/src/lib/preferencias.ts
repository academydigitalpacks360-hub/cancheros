import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Pequeñas preferencias del jugador guardadas en el celular (no son secretas). */
export const preferencia = {
  leer: async (clave: string): Promise<string | null> => {
    try {
      return Platform.OS === 'web' ? (globalThis.localStorage?.getItem(clave) ?? null) : await SecureStore.getItemAsync(clave);
    } catch {
      return null;
    }
  },
  guardar: async (clave: string, valor: string) => {
    try {
      if (Platform.OS === 'web') globalThis.localStorage?.setItem(clave, valor);
      else await SecureStore.setItemAsync(clave, valor);
    } catch {
      /* si no se puede guardar, se usa el valor por defecto la próxima vez */
    }
  },
};
