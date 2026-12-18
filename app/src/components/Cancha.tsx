import Svg, { Circle, Defs, Line, LinearGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';

/** Dibujo de una cancha vista desde arriba, con el tipo (F5, F7…) en la esquina. */
export function DibujoCancha({ tipo, ancho, alto, balon }: { tipo: string; ancho: number; alto: number; balon?: boolean }) {
  return (
    <Svg width={ancho} height={alto} viewBox="0 0 200 120" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id="luz" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#fff" stopOpacity={0.16} />
          <Stop offset="1" stopColor="#000" stopOpacity={0.14} />
        </LinearGradient>
      </Defs>
      {Array.from({ length: 8 }, (_, i) => (
        <Rect key={i} x={i * 25} y={0} width={25} height={120} fill={i % 2 ? '#1a8d45' : '#15803d'} />
      ))}
      <Rect width={200} height={120} fill="url(#luz)" />
      <Rect x={10} y={9} width={180} height={102} rx={2} fill="none" stroke="#fff" strokeWidth={1.6} opacity={0.92} />
      <Line x1={100} y1={9} x2={100} y2={111} stroke="#fff" strokeWidth={1.6} opacity={0.92} />
      <Circle cx={100} cy={60} r={15} fill="none" stroke="#fff" strokeWidth={1.6} opacity={0.92} />
      <Rect x={10} y={38} width={20} height={44} fill="none" stroke="#fff" strokeWidth={1.6} opacity={0.92} />
      <Rect x={170} y={38} width={20} height={44} fill="none" stroke="#fff" strokeWidth={1.6} opacity={0.92} />
      <Circle cx={100} cy={60} r={2.2} fill="#fff" />
      <Rect x={5} y={50} width={5} height={20} fill="#fff" opacity={0.85} />
      <Rect x={190} y={50} width={5} height={20} fill="#fff" opacity={0.85} />
      {balon && (
        <>
          <Circle cx={66} cy={84} r={4.5} fill="#000" opacity={0.25} />
          <Circle cx={62} cy={76} r={4.5} fill="#fff" />
          <Circle cx={61} cy={75} r={1.6} fill="#222" />
        </>
      )}
      <Rect x={148} y={13} width={38} height={20} rx={5} fill="#0e1f15" opacity={0.75} />
      <SvgText x={167} y={28} textAnchor="middle" fontWeight="700" fontSize={15} fill="#fff">
        {tipo}
      </SvgText>
    </Svg>
  );
}
