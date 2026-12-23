import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Cromo } from '@/components/Cromo';
import { Estadisticas } from '@/components/Estadisticas';
import { Boton, Fila, Pantalla, T } from '@/components/ui';
import { api, urlApi, type Usuario } from '@/lib/api';
import { abrirLegal, abrirSoporte, useConfigApp } from '@/lib/ayuda';
import { useModo, type Modo } from '@/lib/modo';
import { useSesion } from '@/lib/sesion';
import { fuentes, useTema } from '@/lib/tema';

export default function Cuenta() {
  const t = useTema();
  const { salir } = useSesion();
  const [u, setU] = useState<Usuario | null>(null);
  const { modo, cambiar } = useModo();
  const config = useConfigApp();

  const elegirModo = (m: Modo) => {
    if (m === modo) return;
    cambiar(m);
    router.navigate(m === 'dueno' ? '/agenda' : '/');
  };

  // Se recarga al volver de editar el cromo.
  useFocusEffect(useCallback(() => {
    api<Usuario>('/me').then(setU, () => {});
  }, []));

  return (
    <Pantalla>
      <ScrollView contentContainerStyle={e.contenido}>
        <T v="titulo" style={{ marginTop: 8, marginBottom: 14 }}>Tu cuenta</T>

        {/* Una sola app: el jugador reserva y el dueño administra su complejo. */}
        <View style={[e.selector, { backgroundColor: t.suave }]} accessibilityRole="radiogroup">
          {([['jugador', '⚽  Modo jugador'], ['dueno', '🏟️  Modo dueño de cancha']] as const).map(([m, texto]) => (
            <Pressable
              key={m}
              accessibilityRole="radio"
              accessibilityState={{ checked: modo === m }}
              onPress={() => elegirModo(m)}
              style={[e.opcion, modo === m && { backgroundColor: t.verde }]}>
              <T v="etiqueta" color={modo === m ? t.blanco : t.tinta} style={{ textAlign: 'center', fontFamily: fuentes.negrita }}>{texto}</T>
            </Pressable>
          ))}
        </View>
        <T v="pequeno" apagado style={{ marginBottom: 18, textAlign: 'center' }}>
          {modo === 'jugador' ? '¿Tienes canchas? Pasa al modo dueño para manejar tu agenda.' : 'Estás en modo dueño: en "Mi complejo" ves y manejas tu agenda.'}
        </T>
        {u && (
          <View style={e.cromo}>
            <Cromo nombre={u.nombre} numero={u.numero_camiseta} posicion={u.posicion} foto={u.foto_url ? urlApi(u.foto_url) : null} ancho={230} nivel={u.estadisticas?.nivel} partidos={u.estadisticas?.partidos} />
            {!u.foto_url && <T apagado v="pequeno" style={{ marginTop: 12, textAlign: 'center' }}>Sube tu foto y arma tu cromo de jugador.</T>}
            <Boton titulo={u.foto_url ? 'Editar mi cromo' : 'Armar mi cromo'} onPress={() => router.push('/cromo')} style={{ marginTop: 14, alignSelf: 'stretch' }} />
            {u.estadisticas && modo === 'jugador' && (
              <View style={{ alignSelf: 'stretch', marginTop: 14 }}>
                <Estadisticas d={u.estadisticas} />
              </View>
            )}
          </View>
        )}
        <View style={[e.caja, { backgroundColor: t.suave }]}>
          <Fila izq="Nombre" der={u?.nombre || '—'} />
          <Fila izq="Celular" der={u?.telefono ?? '—'} />
        </View>
        <T v="subtitulo" style={{ marginTop: 26, marginBottom: 10 }}>Ayuda</T>
        {config?.soporte_whatsapp && (
          <Pressable
            accessibilityRole="button"
            onPress={() => abrirSoporte(config, u?.telefono ? `(Mi celular: ${u.telefono})` : undefined)}
            style={({ pressed }) => [e.whatsapp, { opacity: pressed ? 0.85 : 1 }]}>
            <T v="subtitulo" color="#fff">💬</T>
            <View style={{ flex: 1 }}>
              <T v="fuerte" color="#fff">Soporte por WhatsApp</T>
              <T v="pequeno" color="#e7fff0">Escríbenos si tienes un problema con una reserva o un pago.</T>
            </View>
          </Pressable>
        )}
        <View style={[e.caja, { backgroundColor: t.suave, marginTop: 10 }]}>
          <Pressable accessibilityRole="link" onPress={() => abrirLegal('terminos')} style={[e.enlace, { borderBottomColor: t.linea }]}>
            <T>Términos y condiciones</T><T apagado>›</T>
          </Pressable>
          <Pressable accessibilityRole="link" onPress={() => abrirLegal('privacidad')} style={[e.enlace, { borderBottomWidth: 0 }]}>
            <T>Política de privacidad</T><T apagado>›</T>
          </Pressable>
        </View>
        <Boton titulo="Cerrar sesión" variante="secundario" onPress={salir} style={{ marginTop: 20 }} />
      </ScrollView>
    </Pantalla>
  );
}

const e = StyleSheet.create({
  contenido: { padding: 18, paddingTop: 4, maxWidth: 640, width: '100%', alignSelf: 'center' },
  cromo: { alignItems: 'center', marginBottom: 20 },
  selector: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4, marginBottom: 8 },
  opcion: { flex: 1, minHeight: 48, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  whatsapp: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1f9e4f', borderRadius: 14, padding: 14 },
  enlace: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  caja: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4 },
});
