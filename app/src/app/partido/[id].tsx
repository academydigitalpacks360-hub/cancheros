import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
            calificar={(j, asistio, estrellas) => hacer(`/convocatorias/${c.id}/jugadores/${j.id}/calificar`, { asistio, ...(estrellas ? { estrellas } : {}) })}
          />
        ) : (
          <View style={{ gap: 10, marginTop: 8 }}>
            {c.mi_estado === 'aceptado' ? (
              <>
                <Aviso tipo="info" texto={`¡Estás dentro! Llega 10 minutos antes${c.aporte ? ` y lleva tu aporte de ${pesos(c.aporte)}` : ''}.`} />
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

function VistaCreador({ c, pendientes, aceptados, empezo, ocupado, lugar, decidir, calificar }: {
  c: ConvocatoriaDetalle;
  pendientes: Jugador[];
  aceptados: Jugador[];
  empezo: boolean;
  ocupado: boolean;
  lugar: string;
  decidir: (j: Jugador, aceptar: boolean) => void;
  calificar: (j: Jugador, asistio: boolean, estrellas?: number) => void;
}) {
  const t = useTema();
  const deComplejo = c.tipo === 'complejo';
  return (
    <>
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
          {empezo && (
            <View style={{ marginTop: 8, gap: 6 }}>
              <View style={e.filaCalif}>
                <T v="pequeno">¿Llegó?</T>
                {[true, false].map((x) => (
                  <Pressable key={String(x)} onPress={() => calificar(j, x, x ? (j.calificacion ?? undefined) : undefined)} style={[e.opcion, { backgroundColor: (j.asistio ?? true) === x ? t.verde : t.suave }]} accessibilityRole="radio" accessibilityState={{ checked: (j.asistio ?? true) === x }}>
                    <T v="pequeno" color={(j.asistio ?? true) === x ? t.blanco : t.tinta}>{x ? 'Sí' : 'No llegó'}</T>
                  </Pressable>
                ))}
              </View>
              {!deComplejo && j.asistio !== false && (
                <View style={e.filaCalif}>
                  <T v="pequeno">Fair play</T>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable key={n} onPress={() => calificar(j, true, n)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`${n} estrellas`}>
                      <T v="subtitulo" color={(j.calificacion ?? 0) >= n ? '#e6a700' : t.linea}>★</T>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      ))}
      {empezo && aceptados.length > 0 && <T v="pequeno" apagado style={{ marginTop: 8 }}>Lo que marques cuenta en las estadísticas de cada jugador.</T>}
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
});
