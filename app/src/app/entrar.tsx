import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { DibujoCancha } from '@/components/Cancha';
import { CampoNumero, numeroDe, SelectorPosicion } from '@/components/PerfilJugador';
import { Aviso, Boton, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, type Posicion, type Usuario } from '@/lib/api';
import { abrirLegal } from '@/lib/ayuda';
import { preferencia } from '@/lib/preferencias';
import { useSesion } from '@/lib/sesion';
import { APP_NOMBRE, fuentes, useTema } from '@/lib/tema';

/** Entrar con el número de celular y un código de 6 dígitos que llega por SMS. */
export default function Entrar() {
  const t = useTema();
  const { entrar } = useSesion();
  const [paso, setPaso] = useState<'telefono' | 'codigo'>('telefono');
  const [numero, setNumero] = useState('');
  const [nombre, setNombre] = useState('');
  const [camiseta, setCamiseta] = useState('');
  const [posicion, setPosicion] = useState<Posicion | null>(null);
  const [codigo, setCodigo] = useState('');
  const [codigoDev, setCodigoDev] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  // Autorización expresa (Ley 1581): se pide una vez y se recuerda en el celular.
  const [acepta, setAcepta] = useState(false);
  const [yaAcepto, setYaAcepto] = useState(false);

  useEffect(() => {
    preferencia.leer(CLAVE_TERMINOS).then((v) => v === '1' && setYaAcepto(true));
  }, []);

  const telefono = '+57' + numero.replace(/\D/g, '');
  const numeroValido = /^3\d{9}$/.test(numero.replace(/\D/g, ''));

  async function pedirCodigo() {
    setError(null);
    setCargando(true);
    try {
      const r = await api<{ codigo_dev?: string }>('/auth/otp', { method: 'POST', body: { telefono } });
      setCodigoDev(r.codigo_dev ?? null);
      setPaso('codigo');
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setCargando(false);
    }
  }

  async function verificar() {
    setError(null);
    setCargando(true);
    try {
      const r = await api<{ token: string; usuario: Usuario }>('/auth/verificar', {
        method: 'POST',
        body: {
          telefono,
          codigo,
          ...(nombre.trim() ? { nombre: nombre.trim() } : {}),
          ...(camiseta ? { numero_camiseta: numeroDe(camiseta) } : {}),
          ...(posicion ? { posicion } : {}),
          ...(acepta || yaAcepto ? { acepta_terminos: true } : {}),
        },
      });
      if (acepta) await preferencia.guardar(CLAVE_TERMINOS, '1');
      await entrar(r.token);
    } catch (e) {
      setError(mensajeDe(e));
      setCargando(false);
    }
  }

  const entrada = [e.entrada, { backgroundColor: t.tarjeta, borderColor: t.linea, color: t.tinta }];

  return (
    <Pantalla bordes={['top', 'bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={e.contenido} keyboardShouldPersistTaps="handled">
          <View style={e.portada}>
            <DibujoCancha tipo="F5" ancho={340} alto={190} balon />
          </View>
          <T v="titulo" style={{ fontSize: 44, lineHeight: 46 }}>{APP_NOMBRE}</T>
          <T apagado style={{ marginBottom: 24 }}>Encuentra cancha cerca y apártala en dos toques.</T>

          {paso === 'telefono' ? (
            <>
              <T v="etiqueta">Tu celular</T>
              <View style={e.filaTel}>
                <View style={[e.prefijo, { backgroundColor: t.suave }]}><T v="fuerte">+57</T></View>
                <TextInput
                  value={numero}
                  onChangeText={setNumero}
                  placeholder="300 123 4567"
                  placeholderTextColor={t.apagado}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  maxLength={12}
                  style={[entrada, { flex: 1 }]}
                  accessibilityLabel="Número de celular"
                />
              </View>
              <T v="etiqueta">Tu nombre (si es tu primera vez)</T>
              <TextInput value={nombre} onChangeText={setNombre} placeholder="Ej. Ana" placeholderTextColor={t.apagado} autoComplete="name" style={entrada} accessibilityLabel="Tu nombre" />
              <T v="etiqueta">Número de camiseta (opcional)</T>
              <CampoNumero valor={camiseta} alCambiar={setCamiseta} />
              <T v="etiqueta">¿En qué posición juegas? (opcional)</T>
              <SelectorPosicion valor={posicion} alCambiar={setPosicion} />
              <T v="pequeno" apagado style={{ marginTop: -8, marginBottom: 12 }}>Salen en tu cromo de jugador. Puedes cambiarlos después en Cuenta.</T>
              {error && <Aviso texto={error} />}
              {!yaAcepto && (
                <View style={e.acepta}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: acepta }}
                    accessibilityLabel="Acepto los términos y condiciones y la política de privacidad"
                    onPress={() => setAcepta(!acepta)}
                    hitSlop={8}
                    style={[e.casilla, { borderColor: acepta ? t.verde : t.linea, backgroundColor: acepta ? t.verde : t.tarjeta }]}>
                    {acepta && <T v="fuerte" color={t.blanco} style={{ fontSize: 15, lineHeight: 18 }}>✓</T>}
                  </Pressable>
                  <T v="pequeno" style={{ flex: 1 }}>
                    Acepto los{' '}
                    <T v="pequeno" color={t.verde} style={e.enlace} onPress={() => abrirLegal('terminos')}>Términos y condiciones</T>
                    {' '}y autorizo el tratamiento de mis datos según la{' '}
                    <T v="pequeno" color={t.verde} style={e.enlace} onPress={() => abrirLegal('privacidad')}>Política de privacidad</T>.
                  </T>
                </View>
              )}
              <Boton titulo="Enviarme el código" onPress={pedirCodigo} deshabilitado={!numeroValido || !(acepta || yaAcepto)} cargando={cargando} style={{ marginTop: 8 }} />
            </>
          ) : (
            <>
              <T v="etiqueta">Escribe el código que te enviamos al {telefono}</T>
              <TextInput
                value={codigo}
                onChangeText={(v) => setCodigo(v.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                placeholderTextColor={t.apagado}
                keyboardType="number-pad"
                autoComplete="sms-otp"
                textContentType="oneTimeCode"
                autoFocus
                style={[entrada, e.codigo]}
                accessibilityLabel="Código de 6 dígitos"
              />
              {codigoDev && <Aviso tipo="info" texto={`Modo desarrollo: tu código es ${codigoDev}`} />}
              {error && <Aviso texto={error} />}
              <Boton titulo="Entrar" onPress={verificar} deshabilitado={codigo.length !== 6} cargando={cargando} style={{ marginTop: 8 }} />
              <Boton titulo="Cambiar número" variante="secundario" onPress={() => { setPaso('telefono'); setCodigo(''); setError(null); }} style={{ marginTop: 10 }} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Pantalla>
  );
}

const CLAVE_TERMINOS = 'cancheros.terminos';

const e = StyleSheet.create({
  acepta: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginTop: 4, marginBottom: 8 },
  casilla: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  enlace: { textDecorationLine: 'underline', fontFamily: fuentes.semi },
  contenido: { padding: 20, paddingTop: 12, maxWidth: 480, width: '100%', alignSelf: 'center' },
  portada: { borderRadius: 22, overflow: 'hidden', marginBottom: 22, alignItems: 'center', backgroundColor: '#15803d' },
  filaTel: { flexDirection: 'row', gap: 8 },
  prefijo: { minHeight: 52, paddingHorizontal: 14, borderRadius: 12, justifyContent: 'center', marginTop: 6, marginBottom: 16 },
  entrada: { minHeight: 52, borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 14, fontSize: 17, fontFamily: fuentes.media, marginTop: 6, marginBottom: 16 },
  codigo: { fontSize: 28, letterSpacing: 10, textAlign: 'center', fontFamily: fuentes.negrita },
});
