import { useColorScheme } from 'react-native';

export const APP_NOMBRE = 'Cancha Ya';

const paletas = {
  light: { fondo: '#f6f7f3', tarjeta: '#ffffff', suave: '#eef2ec', tinta: '#0e1f15', apagado: '#56675b', linea: '#d3dcd5', avisoFondo: '#fff1e8', avisoTinta: '#8a3300', errorFondo: '#fdecea', errorTinta: '#8b1d14', naranjaTexto: '#c24600' },
  dark: { fondo: '#08110b', tarjeta: '#111d16', suave: '#18271e', tinta: '#e9f2eb', apagado: '#9fb4a6', linea: '#26392d', avisoFondo: '#3a1f0f', avisoTinta: '#ffc9a6', errorFondo: '#3b1512', errorTinta: '#ffc2bb', naranjaTexto: '#ff8a45' },
};

export const marca = { verde: '#13803f', verdeOscuro: '#0f7337', naranja: '#ff6a13', blanco: '#ffffff' };

export const fuentes = {
  normal: 'Barlow_400Regular',
  media: 'Barlow_500Medium',
  semi: 'Barlow_600SemiBold',
  negrita: 'Barlow_700Bold',
  titulo: 'BarlowCondensed_700Bold',
};

export type Tema = (typeof paletas)['light'] & typeof marca & { oscuro: boolean };

export function useTema(): Tema {
  const oscuro = useColorScheme() === 'dark';
  return { ...(oscuro ? paletas.dark : paletas.light), ...marca, oscuro };
}
