import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cromo } from '@/components/Cromo';
import { CampoNumero, numeroDe, SelectorPosicion } from '@/components/PerfilJugador';
import { Aviso, Boton, Cargando, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, urlApi, type Posicion, type Usuario } from '@/lib/api';
import { fuentes, useTema } from '@/lib/tema';

/** Recorta y reduce la foto a ~600 px de ancho en JPEG, para que suba rápido y pese poco. */
async function prepararFoto(uri: string) {
  const ctx = ImageManipulator.manipulate(uri).resize({ width: 600 });
  const img = await ctx.renderAsync();
  const r = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  return { uri: r.uri, base64: r.base64 ?? '' };
}

/** Editar el cromo: foto, nombre, número de camiseta y posición, con vista previa en vivo. */
export default function EditarCromo() {
  const t = useTema();
  const insets = useSafeAreaInsets();
  const [u, setU] = useState<Usuario | null>(null);
  const [nombre, setNombre] = useState('');
  const [numero, setNumero] = useState('');
  const [posicion, setPosicion] = useState<Posicion | null>(null);
  const [foto, setFoto] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Usuario>('/me').then((r) => {
      setU(r);
      setNombre(r.nombre);
      setNumero(r.numero_camiseta === null || r.numero_camiseta === undefined ? '' : String(r.numero_camiseta));
      setPosicion(r.posicion ?? null);
      setFoto(r.foto_url ? urlApi(r.foto_url) : null);
    }, (e) => setError(mensajeDe(e)));
  }, []);

  async function elegir(desde: 'galeria' | 'camara') {
    setError(null);
    try {
      const opciones: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [4, 5], quality: 1 };
      let r: ImagePicker.ImagePickerResult;
      if (desde === 'camara') {
        const permiso = await ImagePicker.requestCameraPermissionsAsync();
        if (!permiso.granted) return setError('Para tomarte la foto, permite el uso de la cámara en los ajustes del celular.');
        r = await ImagePicker.launchCameraAsync({ ...opciones, cameraType: ImagePicker.CameraType.front });
      } else {
        r = await ImagePicker.launchImageLibraryAsync(opciones);
      }
      if (r.canceled || !r.assets[0]) return;
      setSubiendo(true);
      const lista = await prepararFoto(r.assets[0].uri);
      setFoto(lista.uri);
      const nuevo = await api<Usuario>('/me/foto', { method: 'PUT', body: { imagen: lista.base64 } });
      setU(nuevo);
    } catch (e) {
      setError(mensajeDe(e));
      setFoto(u?.foto_url ? urlApi(u.foto_url) : null);
    } finally {
      setSubiendo(false);
    }
  }

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      await api<Usuario>('/me', { method: 'PATCH', body: { nombre: nombre.trim(), numero_camiseta: numeroDe(numero), posicion } });
      router.back();
    } catch (e) {
      setError(mensajeDe(e));
      setGuardando(false);
    }
  }

  return (
    <Pantalla>
      <View style={e.barra}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" style={e.volver}>
          <T v="fuerte" color={t.verde}>‹ Volver</T>
        </Pressable>
      </View>
      {!u ? (
        error ? <View style={{ padding: 18 }}><Aviso texto={error} /></View> : <Cargando />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={e.contenido} keyboardShouldPersistTaps="handled">
            <T v="titulo">Mi cromo</T>
            <T apagado style={{ marginBottom: 16 }}>Así te ven tus compañeros de equipo.</T>

            <View style={e.vista}>
              <Cromo nombre={nombre} numero={numeroDe(numero)} posicion={posicion} foto={foto} ancho={260} />
              {subiendo && <View style={[e.subiendo, { backgroundColor: 'rgba(0,0,0,0.35)' }]}><Cargando /></View>}
            </View>

            <View style={e.botonesFoto}>
              <Boton titulo={foto ? 'Cambiar foto' : 'Subir foto'} variante="secundario" onPress={() => elegir('galeria')} deshabilitado={subiendo} style={{ flex: 1 }} />
              {Platform.OS !== 'web' && (
                <Boton titulo="Tomar foto" variante="secundario" onPress={() => elegir('camara')} deshabilitado={subiendo} style={{ flex: 1 }} />
              )}
            </View>
            <T v="pequeno" apagado style={{ marginBottom: 18 }}>Mejor de frente, con buena luz y desde el pecho hacia arriba.</T>

            <T v="etiqueta">Nombre en el cromo</T>
            <TextInput
              value={nombre}
              onChangeText={setNombre}
              maxLength={60}
              placeholder="Tu nombre"
              placeholderTextColor={t.apagado}
              accessibilityLabel="Nombre en el cromo"
              style={[e.entrada, { backgroundColor: t.tarjeta, borderColor: t.linea, color: t.tinta }]}
            />
            <T v="etiqueta">Número de camiseta</T>
            <CampoNumero valor={numero} alCambiar={setNumero} />
            <T v="etiqueta">Posición</T>
            <SelectorPosicion valor={posicion} alCambiar={setPosicion} />
            {error && <Aviso texto={error} />}
          </ScrollView>
          <View style={[e.pie, { backgroundColor: t.tarjeta, borderTopColor: t.linea, paddingBottom: 12 + insets.bottom }]}>
            <Boton titulo="Guardar mi cromo" onPress={guardar} cargando={guardando} deshabilitado={!nombre.trim() || subiendo} />
          </View>
        </KeyboardAvoidingView>
      )}
    </Pantalla>
  );
}

const e = StyleSheet.create({
  barra: { paddingHorizontal: 18, height: 44, justifyContent: 'center' },
  volver: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  contenido: { padding: 18, paddingTop: 4, maxWidth: 520, width: '100%', alignSelf: 'center' },
  vista: { alignItems: 'center', marginBottom: 16 },
  subiendo: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', borderRadius: 16 },
  botonesFoto: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  entrada: { minHeight: 52, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 14, fontSize: 17, fontFamily: fuentes.media, marginTop: 6, marginBottom: 16 },
  pie: { padding: 12, paddingHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth },
});
