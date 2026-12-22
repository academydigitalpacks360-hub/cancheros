import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Cromo } from '@/components/Cromo';
import { Boton, Fila, Pantalla, T } from '@/components/ui';
import { api, urlApi, type Usuario } from '@/lib/api';
import { useSesion } from '@/lib/sesion';
import { useTema } from '@/lib/tema';

export default function Cuenta() {
  const t = useTema();
  const { salir } = useSesion();
  const [u, setU] = useState<Usuario | null>(null);

  // Se recarga al volver de editar el cromo.
  useFocusEffect(useCallback(() => {
    api<Usuario>('/me').then(setU, () => {});
  }, []));

  return (
    <Pantalla>
      <ScrollView contentContainerStyle={e.contenido}>
        <T v="titulo" style={{ marginTop: 8, marginBottom: 14 }}>Tu cuenta</T>
        {u && (
          <View style={e.cromo}>
            <Cromo nombre={u.nombre} numero={u.numero_camiseta} posicion={u.posicion} foto={u.foto_url ? urlApi(u.foto_url) : null} ancho={230} />
            {!u.foto_url && <T apagado v="pequeno" style={{ marginTop: 12, textAlign: 'center' }}>Sube tu foto y arma tu cromo de jugador.</T>}
            <Boton titulo={u.foto_url ? 'Editar mi cromo' : 'Armar mi cromo'} onPress={() => router.push('/cromo')} style={{ marginTop: 14, alignSelf: 'stretch' }} />
          </View>
        )}
        <View style={[e.caja, { backgroundColor: t.suave }]}>
          <Fila izq="Nombre" der={u?.nombre || '—'} />
          <Fila izq="Celular" der={u?.telefono ?? '—'} />
        </View>
        <Boton titulo="Cerrar sesión" variante="secundario" onPress={salir} style={{ marginTop: 20 }} />
      </ScrollView>
    </Pantalla>
  );
}

const e = StyleSheet.create({
  contenido: { padding: 18, paddingTop: 4, maxWidth: 640, width: '100%', alignSelf: 'center' },
  cromo: { alignItems: 'center', marginBottom: 20 },
  caja: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4 },
});
