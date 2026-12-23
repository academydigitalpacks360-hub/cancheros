import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Aviso, Boton, Campo, Chip, T } from '@/components/ui';
import { api, mensajeDe, type TipoCancha } from '@/lib/api';
import { tipoLargo } from '@/lib/formato';
import { useUbicacion } from '@/lib/ubicacion';
import { useTema } from '@/lib/tema';

/** Registrar el complejo desde el celular, usando la ubicación donde está el dueño. */
export function NuevoComplejo({ listo }: { listo: () => void }) {
  const t = useTema();
  const ubicacion = useUbicacion();
  const [nombre, setNombre] = useState('');
  const [direccion, setDireccion] = useState('');
  const [ciudad, setCiudad] = useState('Bogotá');
  const [telefono, setTelefono] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    if (nombre.trim().length < 2 || direccion.trim().length < 3 || ciudad.trim().length < 2) {
      setError('Escribe el nombre, la dirección y la ciudad del complejo.');
      return;
    }
    if (!ubicacion) return;
    setGuardando(true);
    setError(null);
    try {
      await api('/complejos', {
        method: 'POST',
        body: {
          nombre: nombre.trim(),
          direccion: direccion.trim(),
          ciudad: ciudad.trim(),
          lat: ubicacion.lat,
          lng: ubicacion.lng,
          ...(telefono.trim() ? { telefono: telefono.trim() } : {}),
        },
      });
      listo();
    } catch (e) {
      setError(mensajeDe(e));
      setGuardando(false);
    }
  };

  return (
    <View>
      <T v="titulo" style={{ marginBottom: 6 }}>Registra tu complejo</T>
      <T apagado style={{ marginBottom: 18 }}>Publica tus canchas en Cancheros y recibe reservas de jugadores cercanos.</T>
      <Campo etiqueta="Nombre del complejo" valor={nombre} alCambiar={setNombre} placeholder="Ej. Canchas El Golazo" max={80} />
      <Campo etiqueta="Dirección" valor={direccion} alCambiar={setDireccion} placeholder="Calle 100 # 15-20" max={120} />
      <Campo etiqueta="Ciudad" valor={ciudad} alCambiar={setCiudad} max={60} />
      <Campo etiqueta="Teléfono o WhatsApp (opcional)" valor={telefono} alCambiar={setTelefono} teclado="phone-pad" max={20} />
      <View style={[e.ubicacion, { backgroundColor: t.suave }]}>
        <T v="etiqueta">📍 Ubicación en el mapa</T>
        <T v="pequeno" apagado style={{ marginTop: 4 }}>
          {!ubicacion
            ? 'Buscando tu ubicación…'
            : ubicacion.real
              ? 'Usaremos el punto donde estás ahora. Regístralo estando en el complejo para que los jugadores lo encuentren bien.'
              : 'No pudimos ver tu ubicación. Activa el GPS y el permiso de ubicación para Cancheros, y vuelve a abrir esta pantalla estando en el complejo.'}
        </T>
      </View>
      {error && <Aviso texto={error} />}
      <Boton titulo="Registrar complejo" cargando={guardando} deshabilitado={!ubicacion?.real} onPress={guardar} style={{ marginTop: 8 }} />
      <T v="pequeno" apagado style={{ marginTop: 10, textAlign: 'center' }}>Lo revisamos y lo aprobamos para que salga en la app.</T>
    </View>
  );
}

const TIPOS: TipoCancha[] = ['F5', 'F6', 'F7', 'F8', 'F9', 'F11'];
const esHora = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

/** Agregar una cancha con su precio y el mismo horario todos los días. */
export function NuevaCancha({ complejoId, numero, listo, cancelar }: { complejoId: string; numero: number; listo: () => void; cancelar?: () => void }) {
  const [nombre, setNombre] = useState(`Cancha ${numero}`);
  const [tipo, setTipo] = useState<TipoCancha>('F5');
  const [precio, setPrecio] = useState('');
  const [abre, setAbre] = useState('08:00');
  const [cierra, setCierra] = useState('23:00');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    const valor = Number(precio.replace(/\D/g, ''));
    if (!nombre.trim()) return setError('Ponle un nombre a la cancha.');
    if (!valor) return setError('Escribe el precio por hora.');
    if (!esHora(abre) || !esHora(cierra) || cierra <= abre) return setError('Revisa el horario: usa el formato 08:00 y que cierre después de abrir.');
    setGuardando(true);
    setError(null);
    try {
      await api(`/complejos/${complejoId}/canchas`, {
        method: 'POST',
        body: {
          nombre: nombre.trim(),
          tipo,
          precio_hora: valor,
          horarios: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia_semana: d, abre, cierra })),
        },
      });
      listo();
    } catch (e) {
      setError(mensajeDe(e));
      setGuardando(false);
    }
  };

  return (
    <View>
      <T v="subtitulo" style={{ marginBottom: 12 }}>Agregar cancha</T>
      <Campo etiqueta="Nombre" valor={nombre} alCambiar={setNombre} max={40} />
      <T v="etiqueta">Tipo</T>
      <View style={e.tipos}>
        {TIPOS.map((x) => <Chip key={x} texto={tipoLargo(x)} activo={tipo === x} onPress={() => setTipo(x)} />)}
      </View>
      <Campo etiqueta="Precio por hora (pesos)" valor={precio} alCambiar={(v) => setPrecio(v.replace(/\D/g, ''))} placeholder="90000" teclado="number-pad" max={7} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><Campo etiqueta="Abre" valor={abre} alCambiar={setAbre} placeholder="08:00" max={5} /></View>
        <View style={{ flex: 1 }}><Campo etiqueta="Cierra" valor={cierra} alCambiar={setCierra} placeholder="23:00" max={5} /></View>
      </View>
      <T v="pequeno" apagado style={{ marginTop: -6, marginBottom: 10 }}>El mismo horario todos los días. Puedes ajustarlo por día en el panel web.</T>
      {error && <Aviso texto={error} />}
      <Boton titulo="Guardar cancha" cargando={guardando} onPress={guardar} />
      {cancelar && <Boton titulo="Cancelar" variante="secundario" onPress={cancelar} style={{ marginTop: 10 }} />}
    </View>
  );
}

const e = StyleSheet.create({
  ubicacion: { borderRadius: 12, padding: 12, marginBottom: 8 },
  tipos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6, marginBottom: 14 },
});
