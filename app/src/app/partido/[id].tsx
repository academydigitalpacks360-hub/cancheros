import { useConfigApp } from '@/lib/ayuda';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Avatar } from '@/components/Convocatoria';
import { Cromo, POSICIONES } from '@/components/Cromo';
import { EstadisticasMini } from '@/components/Estadisticas';
import { Aviso, Boton, Cargando, Pantalla, T } from '@/components/ui';
import { api, mensajeDe, urlApi, type ConvocatoriaDetalle } from '@/lib/api';
import { cuando, pesos, tipoLargo } from '@/lib/formato';
import { useTema } from '@/lib/tema';

type Jugador = ConvocatoriaDetalle['jugadores'][number];

const whatsapp = (telefono: string, texto: string) =>
  Linking.openURL(`https://wa.me/${telefono.replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`);

/** Detalle de una convocatoria: unirse, o (si es tuya) aceptar jugadores, contactarlos y calificarlos. */
export default function Partido() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTema();
  const [c, setC] = useState<ConvocatoriaDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarCierre, setConfirmarCierre] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setC(await api<ConvocatoriaDetalle>(`/convocatorias/${id}`));
      setError(null);
    } catch (e) {
      setError(mensajeDe(e));
    }
  }, [id]);

  useFocusEffect(useCallback(() => { void cargar(); }, [cargar]));

  const hacer = async (ruta: string, body: unknown, mensaje?: string) => {
    setOcupado(true);
    setError(null);
    try {
      await api(ruta, { method: 'POST', body });
      if (mensaje) setAviso(mensaje);
      await cargar();
    } catch (e) {
      setError(mensajeDe(e));
    } finally {
      setOcupado(false);
    }
  };

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/partidos'));

  if (!c) {
    return (
      <Pantalla>
        <Barra volver={volver} />
        {error ? <View style={{ padding: 18 }}><Aviso texto={error} accion={{ titulo: 'Reintentar', onPress: cargar }} /></View> : <Cargando />}
      </Pantalla>
    );
  }

  const deComplejo = c.tipo === 'complejo';
  const faltan = Math.max(0, c.cupos - c.aceptados);
  const empezo = new Date(c.inicio).getTime() <= Date.now();
  const vivo = c.estado !== 'cerrada' && c.reserva_estado !== 'cancelada' && !empezo;
  const pendientes = c.jugadores.filter((j) => j.estado === 'pendiente');
  const aceptados = c.jugadores.filter((j) => j.estado === 'aceptado');
  const lugar = `${c.complejo} (${c.cancha}), ${cuando(c.inicio, c.fin)}`;

  return (
    <Pantalla>
      <Barra volver={volver} />
      <ScrollView contentContainerStyle={e.contenido}>
        <View style={[e.tipo, { backgroundColor: deComplejo ? t.avisoFondo : t.suave }]}>
          <T v="etiqueta" color={deComplejo ? t.avisoTinta : t.tinta}>{deComplejo ? '🏟️ Partido abierto del complejo' : '⚽ Equipo busca jugadores'}</T>
        </View>
        <T v="titulo">{c.complejo}</T>
        <T apagado>{c.cancha} · {tipoLargo(c.tipo_cancha)} · {c.direccion}</T>
        <T v="fuerte" style={{ marginTop: 4 }}>{cuando(c.inicio, c.fin)}</T>
        <Pressable onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}`)} hitSlop={8} accessibilityRole="link">
          <T v="etiqueta" color={t.verde} style={{ marginTop: 6 }}>📍 Cómo llegar</T>
        </Pressable>

        <View style={[e.cupos, { backgroundColor: t.tarjeta, borderColor: t.linea }]}>
          <View style={{ flex: 1 }}>
            <T v="subtitulo" color={c.estado === 'cerrada' ? t.apagado : faltan ? t.naranjaTexto : t.verde}>
              {c.estado === 'cerrada' ? 'Convocatoria cerrada' : faltan ? `${deComplejo ? 'Quedan' : 'Faltan'} ${faltan} de ${c.cupos}` : '¡Completo!'}
            </T>
            {c.posicion && <T v="pequeno" apagado>Buscan: {POSICIONES[c.posicion].nombre.toLowerCase()}</T>}
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <T v="subtitulo">{c.aporte ? pesos(c.aporte) : 'Gratis'}</T>
            <T v="pequeno" apagado>por jugador</T>
          </View>
        </View>
        {c.aporte > 0 && (
          <T v="pequeno" apagado style={{ marginBottom: 8 }}>
            {deComplejo ? 'Se paga en el complejo al llegar.' : 'Se le paga al capitán en efectivo o Nequi. La app no cobra este aporte.'}
          </T>
        )}
        {c.mensaje && (
          <View style={[e.mensaje, { backgroundColor: t.suave }]}>
            <T>“{c.mensaje}”</T>
          </View>
        )}

        {!c.soy_creador && !deComplejo && (
          <View style={e.capitan}>
            <Avatar j={c.creador} tam={46} />
            <View style={{ flex: 1 }}>
              <T v="fuerte">{c.creador.nombre || 'Capitán'}</T>
              <T v="pequeno" apagado>Capitán{c.creador.posicion ? ` · ${POSICIONES[c.creador.posicion].nombre}` : ''}</T>
            </View>
          </View>
        )}

        {aviso && <Aviso tipo="info" texto={aviso} />}
        {error && <Aviso texto={error} />}

        {c.soy_creador ? (
          <VistaCreador
            c={c}
            pendientes={pendientes}
            aceptados={aceptados}
            empezo={empezo}
            ocupado={ocupado}
            lugar={lugar}
            decidir={(j, aceptar) => hacer(`/convocatorias/${c.id}/jugadores/${j.id}`, { accion: aceptar ? 'aceptar' : 'rechazar' }, aceptar ? `Aceptaste a ${j.nombre}. Le avisamos.` : undefined)}
            calificar={(j, body) => hacer(`/convocatorias/${c.id}/jugadores/${j.id}/calificar`, body)}
            recibir={async (codigo) => {
              const r = await api<{ jugador: { nombre: string }; aporte: number; ya_estaba: boolean }>(`/convocatorias/${c.id}/llegada`, { method: 'POST', body: { codigo } });
              await cargar();
              return r.ya_estaba
                ? `${r.jugador.nombre} ya estaba recibido.`
                : `✓ ${r.jugador.nombre} llegó.${r.aporte ? ` Cóbrale ${pesos(r.aporte)}.` : ''}`;
            }}
          />
        ) : (
          <View style={{ gap: 10, marginTop: 8 }}>
            {c.mi_estado === 'aceptado' ? (
              <>
                <Aviso tipo="info" texto={`¡Estás dentro! Llega 10 minutos antes${c.aporte ? ` y lleva tu aporte de ${pesos(c.aporte)}` : ''}.`} />
                <CodigoLlegada c={c} />
                {c.contacto && (
                  <Boton
                    titulo={deComplejo ? 'Escribirle al complejo' : 'Escribirle al capitán'}
                    onPress={() => whatsapp(c.contacto!, `Hola, soy de Cancheros. Me apunté al partido en ${lugar}.`)}
                  />
                )}
              </>
            ) : c.mi_estado === 'pendiente' ? (
              <Aviso tipo="info" texto="Le avisamos al capitán. Te llega un aviso cuando te acepte." />
            ) : c.mi_estado === 'rechazado' ? (
              <Aviso tipo="info" texto="El capitán eligió a otros jugadores esta vez. ¡Mira otros partidos!" />
            ) : vivo && c.estado === 'abierta' ? (
              <Boton
                titulo={deComplejo ? 'Me apunto' : 'Quiero jugar'}
                cargando={ocupado}
                onPress={() => hacer(`/convocatorias/${c.id}/unirme`, {}, deComplejo ? '¡Listo! Quedaste apuntado.' : 'Le avisamos al capitán. Verá tu cromo y tus estadísticas.')}
              />
            ) : (
              <Aviso tipo="info" texto={empezo ? 'Este partido ya empezó.' : 'Esta convocatoria ya no recibe jugadores.'} />
            )}
            {vivo && (c.mi_estado === 'aceptado' || c.mi_estado === 'pendiente') && (
              <Boton titulo="Ya no puedo ir" variante="secundario" deshabilitado={ocupado} onPress={() => hacer(`/convocatorias/${c.id}/retirarme`, {}, 'Te retiraste del partido.')} />
            )}
          </View>
        )}

        {c.soy_creador && vivo && (
          <View style={{ marginTop: 24, gap: 10 }}>
            {!confirmarCierre ? (
              <Boton titulo={deComplejo ? 'Cancelar partido abierto' : 'Cerrar convocatoria'} variante="secundario" onPress={() => setConfirmarCierre(true)} />
            ) : (
              <>
                <T v="pequeno">
                  {deComplejo ? 'La hora vuelve a quedar libre y avisamos a los apuntados.' : 'Avisamos a los jugadores que aceptaste. Tu reserva sigue igual.'}
                </T>
                <Boton titulo="Sí, cerrar" variante="peligro" cargando={ocupado} onPress={() => hacer(`/convocatorias/${c.id}/cerrar`, {}, 'Convocatoria cerrada.').then(() => setConfirmarCierre(false))} />
                <Boton titulo="No, volver" variante="secundario" onPress={() => setConfirmarCierre(false)} />
              </>
            )}
          </View>
        )}
      </ScrollView>
    </Pantalla>
  );
}

function Barra({ volver }: { volver: () => void }) {
  const t = useTema();
  return (
    <View style={e.barra}>
      <Pressable onPress={volver} hitSlop={12} accessibilityRole="button">
        <T v="fuerte" color={t.verde}>‹ Volver</T>
      </Pressable>
    </View>
  );
}

/** El código del jugador, para entregarlo al llegar. */
function CodigoLlegada({ c }: { c: ConvocatoriaDetalle }) {
  const t = useTema();
  const quien = c.tipo === 'complejo' ? 'al complejo' : 'al capitán';
  if (c.mi_asistencia === true) {
    return (
      <View style={[e.codigo, { backgroundColor: t.verde }]}>
        <T v="subtitulo" color={t.blanco}>✓ Llegada confirmada</T>
        <T v="pequeno" color={t.blanco} style={{ textAlign: 'center' }}>Este partido ya cuenta en tu cromo y en tu nivel.</T>
      </View>
    );
  }
  if (c.mi_asistencia === false) {
    return <Aviso texto={`Marcaron que no llegaste a este partido. Si sí fuiste, escríbele ${quien}.`} />;
  }
  if (!c.mi_codigo) return null;
  return (
    <View style={[e.codigo, { backgroundColor: t.tarjeta, borderColor: t.naranja }]} accessibilityLabel={`Tu código de llegada es ${c.mi_codigo.split('').join(' ')}`}>
      <T v="etiqueta" apagado>TU CÓDIGO DE LLEGADA</T>
      <T v="titulo" style={{ fontSize: 48, lineHeight: 54, letterSpacing: 10 }}>{c.mi_codigo}</T>
      <T v="pequeno" apagado style={{ textAlign: 'center' }}>
        Dáselo {quien} cuando llegues{c.aporte ? ` y pagues tus ${pesos(c.aporte)}` : ''}. Así queda verificado que jugaste y subes de nivel. No lo compartas antes.
      </T>
    </View>
  );
}

/** Caja para que quien convocó escriba el código de cada jugador que llega. */
function RecibirLlegadas({ c, recibir, llegaron, total }: { c: ConvocatoriaDetalle; recibir: (codigo: string) => Promise<string>; llegaron: number; total: number }) {
  const configApp = useConfigApp();
  const t = useTema();
  const [codigo, setCodigo] = useState('');
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  async function enviar() {
    setEnviando(true);
    try {
      setResultado({ ok: true, texto: await recibir(codigo) });
      setCodigo('');
    } catch (err) {
      setResultado({ ok: false, texto: mensajeDe(err) });
    } finally {
      setEnviando(false);
    }
  }
  return (
    <View style={[e.recibir, { backgroundColor: t.tarjeta, borderColor: t.verde }]}>
      <T v="subtitulo">Recibir jugadores</T>
      <T v="pequeno" apagado>
        Pídele a cada jugador su código de llegada (lo tiene en su app) cuando te pague{c.aporte ? ` sus ${pesos(c.aporte)}` : ''}. Solo así le cuenta el partido{c.tipo === 'complejo' && configApp?.cobros_activos !== false ? ' y entra en la comisión' : ''}.
      </T>
      <View style={e.filaCodigo}>
        <TextInput
          value={codigo}
          onChangeText={(v) => { setCodigo(v.replace(/\D/g, '').slice(0, 4)); setResultado(null); }}
          keyboardType="number-pad"
          maxLength={4}
          placeholder="0000"
          placeholderTextColor={t.apagado}
          accessibilityLabel="Código de llegada del jugador"
          onSubmitEditing={() => codigo.length === 4 && enviar()}
          style={[e.inputCodigo, { borderColor: t.linea, color: t.tinta, backgroundColor: t.fondo }]}
        />
        <Boton titulo="Confirmar llegada" deshabilitado={codigo.length !== 4} cargando={enviando} onPress={enviar} style={{ flex: 1 }} />
      </View>
      {resultado && <Aviso tipo={resultado.ok ? 'info' : undefined} texto={resultado.texto} />}
      <T v="fuerte" color={t.verde}>Llegaron {llegaron} de {total}</T>
    </View>
  );
}

function VistaCreador({ c, pendientes, aceptados, empezo, ocupado, lugar, decidir, calificar, recibir }: {
  c: ConvocatoriaDetalle;
  pendientes: Jugador[];
  aceptados: Jugador[];
  empezo: boolean;
  ocupado: boolean;
  lugar: string;
  decidir: (j: Jugador, aceptar: boolean) => void;
  calificar: (j: Jugador, body: { asistio?: boolean | null; estrellas?: number }) => void;
  recibir: (codigo: string) => Promise<string>;
}) {
  const t = useTema();
  const deComplejo = c.tipo === 'complejo';
  const verEstado = empezo || c.recibir_llegadas;
  return (
    <>
      {c.recibir_llegadas && aceptados.length > 0 && (
        <RecibirLlegadas c={c} recibir={recibir} llegaron={aceptados.filter((j) => j.asistio === true).length} total={aceptados.length} />
      )}
      {!deComplejo && (
        <>
          <T v="subtitulo" style={e.seccion}>Quieren jugar ({pendientes.length})</T>
          {pendientes.length === 0 ? (
            <T apagado>Avisamos a los jugadores cercanos. Cuando alguien se postule, te llega un aviso y aparece aquí con su cromo.</T>
          ) : (
            pendientes.map((j) => (
              <View key={j.id} style={[e.postulante, { backgroundColor: t.tarjeta, borderColor: t.linea }]}>
                <Cromo nombre={j.nombre} numero={j.numero_camiseta} posicion={j.posicion} foto={j.foto_url ? urlApi(j.foto_url) : null} ancho={112} nivel={j.estadisticas.nivel} />
                <View style={{ flex: 1, gap: 8 }}>
                  <T v="fuerte">{j.nombre || 'Jugador'}</T>
                  <EstadisticasMini d={j.estadisticas} />
                  <Boton titulo="Aceptar" deshabilitado={ocupado || c.estado !== 'abierta'} onPress={() => decidir(j, true)} />
                  <Boton titulo="No esta vez" variante="secundario" deshabilitado={ocupado} onPress={() => decidir(j, false)} />
                </View>
              </View>
            ))
          )}
        </>
      )}

      <T v="subtitulo" style={e.seccion}>{deComplejo ? 'Apuntados' : 'En tu equipo'} ({aceptados.length} de {c.cupos})</T>
      {aceptados.length === 0 && <T apagado>{deComplejo ? 'Todavía nadie se apunta. Avisamos a los jugadores cercanos.' : 'Aún no aceptas a nadie.'}</T>}
      {aceptados.map((j) => (
        <View key={j.id} style={[e.aceptado, { borderBottomColor: t.linea }]}>
          <View style={e.filaJugador}>
            <Avatar j={j} tam={42} />
            <View style={{ flex: 1 }}>
              <T v="fuerte">{j.nombre || 'Jugador'}{j.numero_camiseta !== null ? ` · ${j.numero_camiseta}` : ''}</T>
              <T v="pequeno" apagado>{j.estadisticas.partidos} PJ · {j.posicion ? POSICIONES[j.posicion].nombre : 'Jugador'}</T>
            </View>
            {j.telefono && !empezo && (
              <Pressable
                onPress={() => whatsapp(j.telefono!, `Hola ${j.nombre}, te escribo por el partido de Cancheros en ${lugar}.`)}
                style={e.wa}
                accessibilityRole="button"
                accessibilityLabel={`Escribirle a ${j.nombre} por WhatsApp`}>
                <T v="etiqueta" color="#fff">WhatsApp</T>
              </Pressable>
            )}
          </View>
          {verEstado && (
            <View style={{ marginTop: 8, gap: 6 }}>
              <View style={e.filaCalif}>
                {j.asistio === true ? (
                  <View style={[e.opcion, { backgroundColor: t.verde }]}><T v="pequeno" color={t.blanco}>✓ Llegó</T></View>
                ) : j.asistio === false ? (
                  <>
                    <View style={[e.opcion, { backgroundColor: t.errorFondo }]}><T v="pequeno" color={t.errorTinta}>No llegó</T></View>
                    <Pressable onPress={() => calificar(j, { asistio: null })} hitSlop={6} accessibilityRole="button">
                      <T v="pequeno" color={t.verde}>Deshacer</T>
                    </Pressable>
                  </>
                ) : (
                  <>
                    <View style={[e.opcion, { backgroundColor: t.suave }]}><T v="pequeno">Esperando su código</T></View>
                    {empezo && (
                      <Pressable onPress={() => calificar(j, { asistio: false })} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Marcar que ${j.nombre} no llegó`}>
                        <T v="pequeno" color={t.errorTinta}>No llegó</T>
                      </Pressable>
                    )}
                  </>
                )}
              </View>
              {!deComplejo && j.asistio === true && (
                <View style={e.filaCalif}>
                  <T v="pequeno">Fair play</T>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable key={n} onPress={() => calificar(j, { estrellas: n })} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${n} estrellas`}>
                      <T v="subtitulo" color={(j.calificacion ?? 0) >= n ? '#e6a700' : t.linea}>★</T>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      ))}
      {empezo && aceptados.length > 0 && <T v="pequeno" apagado style={{ marginTop: 8 }}>Solo cuenta como jugado quien te dio su código. Marca "No llegó" a quien faltó: baja su asistencia.</T>}
    </>
  );
}

const e = StyleSheet.create({
  barra: { paddingHorizontal: 18, paddingVertical: 10 },
  contenido: { padding: 18, paddingTop: 0, paddingBottom: 48, maxWidth: 640, width: '100%', alignSelf: 'center' },
  tipo: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, marginBottom: 8 },
  cupos: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, borderWidth: 1, padding: 14, marginTop: 16, marginBottom: 6 },
  mensaje: { borderRadius: 12, padding: 12, marginVertical: 6 },
  capitan: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  seccion: { marginTop: 22, marginBottom: 10 },
  postulante: { flexDirection: 'row', gap: 12, borderRadius: 16, borderWidth: 1, padding: 12, marginBottom: 10 },
  aceptado: { paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  filaJugador: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  wa: { backgroundColor: '#1f9e4f', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  filaCalif: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 54 },
  opcion: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  codigo: { borderRadius: 16, borderWidth: 2, borderColor: 'transparent', padding: 16, alignItems: 'center', gap: 4 },
  recibir: { borderRadius: 16, borderWidth: 2, padding: 14, gap: 10, marginTop: 16 },
  filaCodigo: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  inputCodigo: { width: 110, height: 52, borderRadius: 12, borderWidth: 1.5, fontSize: 26, fontWeight: '700', textAlign: 'center', letterSpacing: 6 },
});
