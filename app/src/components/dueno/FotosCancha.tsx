import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Aviso, T } from '@/components/ui';
import { api, mensajeDe, urlApi, type CanchaDueno, type FotoCancha } from '@/lib/api';
import { prepararFoto } from '@/lib/fotos';
import { useTema } from '@/lib/tema';

const MAX = 6;
const RECOMENDADAS = 3;

/** Fotos de una cancha: el dueño sube hasta 6 y le pedimos al menos 3. */
export function FotosCancha({ complejoId, canchaId, nombre }: { complejoId: string; canchaId: string; nombre: string }) {
  const t = useTema();
  const [fotos, setFotos] = useState<FotoCancha[] | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [elegida, setElegida] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const { canchas } = await api<{ canchas: CanchaDueno[] }>(`/dueno/complejos/${complejoId}/canchas`);
      setFotos(canchas.find((c) => c.id === canchaId)?.fotos ?? []);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [complejoId, canchaId]);

  useEffect(() => {
    setFotos(null);
    setElegida(null);
    void cargar();
  }, [cargar]);

  async function subir(desde: 'galeria' | 'camara') {
    setError(null);
    const opciones: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [16, 10], quality: 1 };
    let r: ImagePicker.ImagePickerResult;
    if (desde === 'camara') {
      const permiso = await ImagePicker.requestCameraPermissionsAsync();
      if (!permiso.granted) return setError('Para tomar la foto, dale permiso de cámara a Cancheros en los ajustes del celular.');
      r = await ImagePicker.launchCameraAsync(opciones);
    } else {
      r = await ImagePicker.launchImageLibraryAsync(opciones);
    }
    if (r.canceled || !r.assets[0]) return;
    setSubiendo(true);
    try {
      const lista = await prepararFoto(r.assets[0].uri, 1200);
      const x = await api<{ fotos: FotoCancha[] }>(`/dueno/canchas/${canchaId}/fotos`, { method: 'POST', body: { imagen: lista.base64 } });
      setFotos(x.fotos);
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setSubiendo(false);
    }
  }

  async function borrar(id: string) {
    setError(null);
    try {
      const x = await api<{ fotos: FotoCancha[] }>(`/dueno/fotos/${id}`, { method: 'DELETE' });
      setFotos(x.fotos);
      setElegida(null);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }

  if (!fotos) return error ? <Aviso texto={error} accion={{ titulo: 'Reintentar', onPress: cargar }} /> : null;
  const faltan = RECOMENDADAS - fotos.length;

  return (
    <View style={[e.caja, { backgroundColor: t.tarjeta, borderColor: t.linea }]}>
      <View style={e.cabeza}>
        <T v="fuerte">Fotos de {nombre}</T>
        <T v="pequeno" apagado>{fotos.length} de {MAX}</T>
      </View>
      {faltan > 0 && (
        <T v="pequeno" color={t.naranjaTexto} style={{ marginBottom: 8 }}>
          {fotos.length === 0 ? 'Sube al menos 3 fotos: ' : `Te falta${faltan > 1 ? 'n' : ''} ${faltan}. `}
          las canchas con fotos reciben más reservas.
        </T>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {fotos.map((f, i) => (
          <Pressable key={f.id} onPress={() => setElegida(elegida === f.id ? null : f.id)} accessibilityLabel={`Foto ${i + 1}. Toca para borrarla`}>
            <Image source={{ uri: urlApi(f.url) }} style={e.mini} contentFit="cover" />
            {i === 0 && <View style={e.portada}><T v="pequeno" color="#fff" style={{ fontSize: 11 }}>PORTADA</T></View>}
            {elegida === f.id && (
              <Pressable onPress={() => borrar(f.id)} style={e.borrar} accessibilityRole="button" accessibilityLabel="Borrar foto">
                <T v="etiqueta" color="#fff">🗑 Borrar</T>
              </Pressable>
            )}
          </Pressable>
        ))}
        {fotos.length < MAX && (
          <>
            <Pressable onPress={() => subir('galeria')} disabled={subiendo} style={[e.mini, e.agregar, { borderColor: t.verde }]} accessibilityRole="button" accessibilityLabel="Subir foto de la galería">
              {subiendo ? <ActivityIndicator color={t.verde} /> : <><T v="subtitulo" color={t.verde}>＋</T><T v="pequeno" color={t.verde}>Galería</T></>}
            </Pressable>
            {Platform.OS !== 'web' && !subiendo && (
              <Pressable onPress={() => subir('camara')} style={[e.mini, e.agregar, { borderColor: t.verde }]} accessibilityRole="button" accessibilityLabel="Tomar foto con la cámara">
                <T v="subtitulo" color={t.verde}>📷</T><T v="pequeno" color={t.verde}>Cámara</T>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
      {fotos.length > 0 && <T v="pequeno" apagado style={{ marginTop: 8 }}>La primera es la portada. Toca una foto para borrarla.</T>}
      {error && <Aviso texto={error} />}
    </View>
  );
}

const e = StyleSheet.create({
  caja: { borderRadius: 16, borderWidth: 1, padding: 14, marginBottom: 14 },
  cabeza: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 },
  mini: { width: 128, height: 80, borderRadius: 10 },
  agregar: { borderWidth: 2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  portada: { position: 'absolute', left: 6, top: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 5, paddingHorizontal: 5 },
  borrar: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 10, backgroundColor: 'rgba(139,29,20,0.82)', alignItems: 'center', justifyContent: 'center' },
});
