import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Boton, Fila, Pantalla, T } from '@/components/ui';
import { api, type Usuario } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { useTema } from '@/lib/tema';

export default function Cuenta() {
  const t = useTema();
  const { salir } = useSesion();
  const [u, setU] = useState<Usuario | null>(null);

  useEffect(() => {
    api<Usuario>('/me').then(setU, () => {});
  }, []);

  return (
    <Pantalla>
      <View style={e.contenido}>
        <T v="titulo" style={{ marginTop: 8, marginBottom: 14 }}>Tu cuenta</T>
        <View style={[e.caja, { backgroundColor: t.suave }]}>
          <Fila izq="Nombre" der={u?.nombre || '—'} />
          <Fila izq="Celular" der={u?.telefono ?? '—'} />
        </View>
        <Boton titulo="Cerrar sesión" variante="secundario" onPress={salir} style={{ marginTop: 20 }} />
      </View>
    </Pantalla>
  );
}

const e = StyleSheet.create({
  contenido: { padding: 18, paddingTop: 4, maxWidth: 640, width: '100%', alignSelf: 'center' },
  caja: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4 },
});
