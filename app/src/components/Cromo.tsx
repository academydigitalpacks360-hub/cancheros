import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { Nivel, Posicion } from '@/lib/api';
import { fuentes } from '@/lib/tema';

/** Color, abreviatura y nombre de cada posición en el cromo. */
export const POSICIONES: Record<Posicion, { nombre: string; corto: string; color: string; oscuro: string }> = {
  arquero: { nombre: 'Arquero', corto: 'ARQ', color: '#f2a900', oscuro: '#8a5a00' },
  defensa: { nombre: 'Defensa', corto: 'DEF', color: '#1d6fe0', oscuro: '#0c3a80' },
  mediocampista: { nombre: 'Mediocampista', corto: 'MED', color: '#13803f', oscuro: '#0a4a24' },
  delantero: { nombre: 'Delantero', corto: 'DEL', color: '#e0332f', oscuro: '#7d1412' },
};
const SIN_POSICION = { nombre: 'Jugador', corto: '—', color: '#4c6656', oscuro: '#1f3328' };

/** El borde del cromo sube de categoría con los partidos jugados. */
export const NIVELES: Record<Nivel, { nombre: string; borde: string; tinta: string }> = {
  novato: { nombre: 'NOVATO', borde: '#fbf7ee', tinta: '#4c6656' },
  titular: { nombre: 'TITULAR', borde: '#c9d1d8', tinta: '#3b4a57' },
  crack: { nombre: 'CRACK', borde: '#e6b93a', tinta: '#6b4c00' },
  leyenda: { nombre: 'LEYENDA', borde: '#2a1748', tinta: '#e6b93a' },
};

export const PROPORCION = 1.4; // alto / ancho, como un cromo de álbum

/**
 * Cromo de jugador al estilo de los álbumes de fútbol: la foto con un "filtro" de color
 * según la posición, el número de camiseta grande, el nombre en una franja y la posición.
 * Diseño propio de Cancheros.
 */
export function Cromo({ nombre, numero, posicion, foto, ancho = 280, nivel, partidos }: {
  nombre: string;
  /** Nivel por partidos jugados: cambia el borde. */
  nivel?: Nivel;
  partidos?: number;
  numero?: number | null;
  posicion?: Posicion | null;
  /** URI de la foto (local o de la API). */
  foto?: string | null;
  ancho?: number;
}) {
  const alto = Math.round(ancho * PROPORCION);
  const p = posicion ? POSICIONES[posicion] : SIN_POSICION;
  const borde = Math.round(ancho * 0.045);
  const w = ancho - borde * 2;
  const h = alto - borde * 2;
  const s = ancho / 280; // escala de textos
  const m = Math.round(w * 0.06); // marco de color alrededor de la foto
  const fw = w - m * 2;
  const fh = Math.round(h * 0.68);
  const bh = Math.round(h * 0.28); // alto de la franja del nombre
  const nombreCromo = (nombre || 'Tu nombre').toUpperCase();
  const numeroTexto = numero === null || numero === undefined ? '' : String(numero);
  const n = nivel ? NIVELES[nivel] : null;
  const etiqueta = `Cromo de ${nombre || 'jugador'}${numeroTexto ? `, número ${numeroTexto}` : ''}, ${p.nombre}${n ? `, nivel ${n.nombre.toLowerCase()}` : ''}${partidos !== undefined ? `, ${partidos} partidos` : ''}`;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={etiqueta} style={[e.sticker, { width: ancho, height: alto, padding: borde, borderRadius: ancho * 0.06 }, n && { backgroundColor: n.borde }]}>
      <View style={[e.carta, { width: w, height: h, borderRadius: ancho * 0.035 }]}>
        {/* Fondo: degradado del color de la posición, rayas diagonales y un balón de agua. */}
        <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="fondo" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={p.color} />
              <Stop offset="1" stopColor={p.oscuro} />
            </LinearGradient>
            <Pattern id="rayas" width={14 * s} height={14 * s} patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
              <Rect width={7 * s} height={14 * s} fill="#ffffff" opacity={0.07} />
            </Pattern>
          </Defs>
          <Rect width={w} height={h} fill="url(#fondo)" />
          <Rect width={w} height={h} fill="url(#rayas)" />
          <G opacity={0.12}>
            <Circle cx={w * 0.78} cy={h * 0.3} r={w * 0.42} stroke="#fff" strokeWidth={3 * s} fill="none" />
            <Circle cx={w * 0.78} cy={h * 0.3} r={w * 0.12} stroke="#fff" strokeWidth={3 * s} fill="none" />
          </G>
        </Svg>

        {/* Ventana de la foto, con marco del color de la posición y el filtro del álbum:
            tono de la posición, brillo arriba, viñeta y sombra hacia abajo. */}
        <View style={[e.foto, { top: m, left: m, width: fw, height: fh, borderRadius: 8 * s, borderWidth: 2 * s }]}>
          {foto ? (
            <Image source={{ uri: foto }} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={150} />
          ) : (
            <Silueta ancho={fw} alto={fh} />
          )}
          <Svg width={fw} height={fh} style={StyleSheet.absoluteFill}>
            <Defs>
              <LinearGradient id="brillo" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#ffffff" stopOpacity={0.22} />
                <Stop offset="0.45" stopColor="#ffffff" stopOpacity={0} />
              </LinearGradient>
              <RadialGradient id="vineta" cx="50%" cy="40%" r="75%">
                <Stop offset="0.55" stopColor="#000" stopOpacity={0} />
                <Stop offset="1" stopColor="#000" stopOpacity={0.4} />
              </RadialGradient>
              <LinearGradient id="baja" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0.6" stopColor={p.oscuro} stopOpacity={0} />
                <Stop offset="1" stopColor={p.oscuro} stopOpacity={0.75} />
              </LinearGradient>
            </Defs>
            {foto && <Rect width={fw} height={fh} fill={p.color} opacity={0.22} />}
            <Rect width={fw} height={fh} fill="url(#brillo)" />
            <Rect width={fw} height={fh} fill="url(#vineta)" />
            <Rect width={fw} height={fh} fill="url(#baja)" />
          </Svg>
          {/* Número de camiseta y marca, sobre la foto. */}
          {numeroTexto !== '' && (
            <Text style={[e.numeroTexto, { position: 'absolute', top: 2 * s, left: 8 * s, fontSize: 60 * s, lineHeight: 64 * s }]}>{numeroTexto}</Text>
          )}
          <View style={[e.marca, { top: 8 * s, right: 8 * s, paddingHorizontal: 7 * s, paddingVertical: 2 * s, borderRadius: 5 * s }]}>
            <Text style={[e.marcaTexto, { fontSize: 11 * s }]}>CANCHEROS</Text>
          </View>
          {n && (
            <View style={[e.marca, { top: 30 * s, right: 8 * s, paddingHorizontal: 7 * s, paddingVertical: 2 * s, borderRadius: 5 * s, backgroundColor: nivel === 'novato' ? 'rgba(0,0,0,0.35)' : n.borde }]}>
              <Text style={[e.marcaTexto, { fontSize: 11 * s, color: nivel === 'novato' ? '#fff' : n.tinta }]}>★ {n.nombre}</Text>
            </View>
          )}
        </View>

        {/* Franja con el nombre y la posición. */}
        <View style={[e.franja, { height: bh }]}>
          <Svg width={w} height={bh} style={StyleSheet.absoluteFill}>
            <Path d={`M0 ${bh * 0.2} L${w} ${bh * 0.06} L${w} ${bh} L0 ${bh} Z`} fill="#fbf7ee" />
            <Path d={`M0 ${bh * 0.2} L${w} ${bh * 0.06} L${w} ${bh * 0.13} L0 ${bh * 0.27} Z`} fill="#ff6a13" />
          </Svg>
          <View style={[e.franjaTexto, { paddingHorizontal: 12 * s, paddingTop: bh * 0.3 }]}>
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={[e.nombre, { fontSize: 30 * s, lineHeight: 32 * s }]}>
              {nombreCromo}
            </Text>
            <View style={[e.filaPos, { marginTop: 4 * s, gap: 8 * s }]}>
              <View style={[e.posCorta, { backgroundColor: p.color, paddingHorizontal: 7 * s, borderRadius: 5 * s }]}>
                <Text style={[e.posCortaTexto, { fontSize: 15 * s, lineHeight: 21 * s }]}>{p.corto}</Text>
              </View>
              <Text style={[e.posNombre, { fontSize: 16 * s, flex: 1 }]} numberOfLines={1}>{p.nombre}</Text>
              {partidos !== undefined && (
                <Text style={[e.posNombre, { fontSize: 15 * s, fontFamily: fuentes.titulo, color: '#0e1f15' }]}>{partidos} PJ</Text>
              )}
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

/** Silueta de jugador cuando todavía no hay foto. */
function Silueta({ ancho, alto }: { ancho: number; alto: number }) {
  const cx = ancho / 2;
  return (
    <Svg width={ancho} height={alto} style={StyleSheet.absoluteFill}>
      <G fill="#ffffff" opacity={0.28}>
        <Circle cx={cx} cy={alto * 0.36} r={ancho * 0.17} />
        <Path d={`M${cx - ancho * 0.36} ${alto} C${cx - ancho * 0.34} ${alto * 0.62} ${cx + ancho * 0.34} ${alto * 0.62} ${cx + ancho * 0.36} ${alto} Z`} />
      </G>
    </Svg>
  );
}

const e = StyleSheet.create({
  sticker: {
    backgroundColor: '#fbf7ee',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  carta: { overflow: 'hidden', backgroundColor: '#fbf7ee' },
  foto: { position: 'absolute', overflow: 'hidden', borderColor: 'rgba(255,255,255,0.85)' },
  numeroTexto: {
    fontFamily: fuentes.titulo,
    color: '#ffffff',
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  marca: { position: 'absolute', backgroundColor: 'rgba(0,0,0,0.35)' },
  marcaTexto: { fontFamily: fuentes.titulo, color: '#ffffff', letterSpacing: 1.5 },
  franja: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  franjaTexto: { flex: 1 },
  nombre: { fontFamily: fuentes.titulo, color: '#0e1f15', letterSpacing: 0.5 },
  filaPos: { flexDirection: 'row', alignItems: 'center' },
  posCorta: {},
  posCortaTexto: { fontFamily: fuentes.titulo, color: '#ffffff', letterSpacing: 1 },
  posNombre: { fontFamily: fuentes.semi, color: '#3b4d41' },
});
