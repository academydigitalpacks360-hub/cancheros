import * as WebBrowser from 'expo-web-browser';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Aviso, Boton, Cargando, Fila, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, type Reserva } from '@/lib/api';
import { cuando, pesos } from '@/lib/formato';
import { useTema } from '@/lib/tema';

const NOMBRES: Record<string, string> = { nequi: 'Nequi', pse: 'PSE', tarjeta: 'Tarjeta', mercadopago: 'Mercado Pago', wompi: 'Wompi' };

/** `metodos` vacío: el jugador elige cómo pagar en la página segura de la pasarela. */
interface ConfigPagos {
  pasarela: string;
  metodos: string[];
}

interface RespuestaPago {
  pago: { id: string; monto: number; estado: 'aprobado' | 'pendiente'; checkout_url: string | null };
  reserva: Reserva;
}

/** Confirmar y pagar un apartado antes de que se venza. */
export default function Pagar() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTema();
  const insets = useSafeAreaInsets();
  const [reserva, setReserva] = useState<Reserva | null>(null);
  const [modo, setModo] = useState<'anticipo' | 'total'>('anticipo');
  const [config, setConfig] = useState<ConfigPagos | null>(null);
  const [metodo, setMetodo] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<string | null>(null);
  const [quedan, setQuedan] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pagando, setPagando] = useState(false);
  const [esperandoPse, setEsperandoPse] = useState(false);
  const listo = useRef(false);

  useEffect(() => {
    api<Reserva>(`/reservas/${id}`).then(setReserva, (e) => setError(mensajeDe(e)));
    api<ConfigPagos>('/pagos/config').then((c) => {
      setConfig(c);
      setMetodo(c.metodos[0] ?? null);
    }, (e) => setError(mensajeDe(e)));
  }, [id]);

  // Cuenta regresiva del apartado.
  useEffect(() => {
    if (!reserva?.expira_en) return;
    const fin = new Date(reserva.expira_en).getTime();
    const tick = () => setQuedan(Math.max(0, Math.ceil((fin - Date.now()) / 1000)));
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, [reserva?.expira_en]);

  // Cuando se paga en la página de la pasarela, el pago se confirma después: preguntamos cada 3 segundos.
  useEffect(() => {
    if (!esperandoPse) return;
    const i = setInterval(async () => {
      const r = await api<Reserva>(`/reservas/${id}`).catch(() => null);
      if (r?.estado === 'confirmada') irAConfirmada();
      else if (r && r.estado !== 'pendiente_pago') {
        setEsperandoPse(false);
        setError(r.motivo_cancelacion ?? 'El pago no se completó.');
      }
    }, 3000);
    return () => clearInterval(i);
  }, [esperandoPse, id]);

  function irAConfirmada() {
    if (listo.current) return;
    listo.current = true;
    router.replace({ pathname: '/confirmada/[id]', params: { id } });
  }

  async function pagar() {
    setPagando(true);
    setError(null);
    try {
      const body = metodo ? { modo, metodo } : { modo };
      const r = await api<RespuestaPago>(`/reservas/${id}/pagar`, { method: 'POST', body });
      if (r.pago.estado === 'aprobado') return irAConfirmada();
      setEsperandoPse(true);
      setCheckout(r.pago.checkout_url);
      if (r.pago.checkout_url) await WebBrowser.openBrowserAsync(r.pago.checkout_url).catch(() => {});
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setPagando(false);
    }
  }

  async function volver() {
    // Suelta el horario para que otro jugador pueda tomarlo.
    if (reserva?.estado === 'pendiente_pago' && !esperandoPse) await api(`/reservas/${id}/soltar`, { method: 'POST' }).catch(() => {});
    router.back();
  }

  const vencido = quedan === 0 && !esperandoPse;
  const monto = reserva ? (modo === 'anticipo' && reserva.anticipo > 0 ? reserva.anticipo : reserva.precio_total) : 0;

  return (
    <Pantalla>
      <View style={e.barra}>
        <Pressable onPress={volver} hitSlop={12} accessibilityRole="button" style={e.volver}>
          <T v="fuerte" color={t.verde}>‹ Cambiar horario</T>
        </Pressable>
      </View>
      {!reserva ? (
        error ? <View style={{ padding: 18 }}><Aviso texto={error} /></View> : <Cargando />
      ) : (
        <>
          <ScrollView contentContainerStyle={e.contenido}>
            <T v="titulo">Confirma y paga</T>
            {vencido ? (
              <Aviso texto="Se acabó el tiempo y el horario se liberó. Vuelve y elige otro." />
            ) : (
              <View style={[e.reloj, { backgroundColor: t.avisoFondo }]}>
                <T color={t.avisoTinta}>Te guardamos la cancha por</T>
                <T v="subtitulo" color={t.avisoTinta} style={{ fontVariant: ['tabular-nums'] }}>
                  {quedan === null ? '--:--' : `${Math.floor(quedan / 60)}:${String(quedan % 60).padStart(2, '0')}`}
                </T>
                <T v="pequeno" color={t.avisoTinta}>Nadie más puede apartarla mientras pagas.</T>
              </View>
            )}

            <View style={[e.caja, { backgroundColor: t.suave }]}>
              <Fila izq="Cancha" der={`${reserva.complejo} · ${reserva.cancha}`} />
              <Fila izq="Cuándo" der={cuando(reserva.inicio, reserva.fin)} />
              {reserva.descuento > 0 && <Fila izq="Descuento relámpago" der={`−${pesos(reserva.descuento)}`} />}
              <Fila izq="Valor de la cancha" der={pesos(reserva.precio_total)} />
            </View>

            {reserva.anticipo > 0 && reserva.anticipo < reserva.precio_total && (
              <>
                <T v="fuerte" style={e.titulo}>¿Cuánto pagas ahora?</T>
                <View style={e.opciones}>
                  <Opcion activa={modo === 'anticipo'} onPress={() => setModo('anticipo')} titulo="Anticipo" detalle={pesos(reserva.anticipo)} />
                  <Opcion activa={modo === 'total'} onPress={() => setModo('total')} titulo="Pago total" detalle={pesos(reserva.precio_total)} />
                </View>
                {modo === 'anticipo' && (
                  <T v="pequeno" apagado style={{ marginTop: 6 }}>
                    El resto ({pesos(reserva.precio_total - reserva.anticipo)}) lo pagas en la cancha.
                  </T>
                )}
              </>
            )}

            <T v="fuerte" style={e.titulo}>Medio de pago</T>
            {config && config.metodos.length > 0 ? (
              <View style={e.opciones}>
                {config.metodos.map((m) => (
                  <Opcion key={m} activa={metodo === m} onPress={() => setMetodo(m)} titulo={NOMBRES[m] ?? m} />
                ))}
              </View>
            ) : config ? (
              <T apagado>
                Pagas con Nequi, PSE o tarjeta en la página segura de {NOMBRES[config.pasarela] ?? config.pasarela}.
              </T>
            ) : null}

            {error && <Aviso texto={error} />}
          </ScrollView>
          <View style={[e.pie, { backgroundColor: t.tarjeta, borderTopColor: t.linea, paddingBottom: 12 + insets.bottom }]}>
            {esperandoPse && (
              <View style={{ marginBottom: 10 }}>
                <Aviso tipo="info" texto="Termina el pago en la página que se abrió. Esta pantalla se actualiza sola cuando el pago se confirme." />
                {checkout && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => WebBrowser.openBrowserAsync(checkout).catch(() => {})}
                    style={e.reabrir}>
                    <T v="fuerte" color={t.verde}>Abrir de nuevo la página de pago</T>
                  </Pressable>
                )}
              </View>
            )}
            <Boton
              titulo={esperandoPse ? 'Esperando confirmación…' : `Pagar ${pesos(monto)}`}
              onPress={pagar}
              cargando={pagando}
              deshabilitado={vencido || esperandoPse || !config}
            />
          </View>
        </>
      )}
    </Pantalla>
  );
}

function Opcion({ titulo, detalle, activa, onPress }: { titulo: string; detalle?: string; activa: boolean; onPress: () => void }) {
  const t = useTema();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: activa }}
      onPress={onPress}
      style={[e.opcion, { borderColor: activa ? t.verde : t.linea, backgroundColor: activa ? (t.oscuro ? '#123a22' : '#e3f2e8') : t.tarjeta }]}>
      <T v="fuerte">{titulo}</T>
      {detalle && <T v="pequeno" apagado>{detalle}</T>}
    </Pressable>
  );
}

const e = StyleSheet.create({
  barra: { paddingHorizontal: 18, height: 44, justifyContent: 'center' },
  volver: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  contenido: { padding: 18, paddingTop: 4, maxWidth: 640, width: '100%', alignSelf: 'center' },
  reloj: { borderRadius: 14, padding: 14, marginVertical: 12 },
  caja: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 4 },
  titulo: { marginTop: 18, marginBottom: 8 },
  opciones: { flexDirection: 'row', gap: 8 },
  opcion: { flex: 1, minHeight: 56, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', padding: 6 },
  reabrir: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  pie: { padding: 12, paddingHorizontal: 18, borderTopWidth: StyleSheet.hairlineWidth },
});
