/**
 * Cliente de la API. La dirección se configura con EXPO_PUBLIC_API_URL
 * (en un celular físico usa la IP de tu computador, no localhost).
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

export class ApiError extends Error {
  constructor(public status: number, public codigo: string, mensaje: string) {
    super(mensaje);
  }
}

let token: string | null = null;
export const fijarToken = (t: string | null) => {
  token = t;
};

let alExpirarSesion: (() => void) | null = null;
export const alCerrarSesion = (fn: () => void) => {
  alExpirarSesion = fn;
};

export async function api<T>(ruta: string, opciones: { method?: string; body?: unknown } = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(API_URL + ruta, {
      method: opciones.method ?? 'GET',
      headers: {
        ...(opciones.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: opciones.body !== undefined ? JSON.stringify(opciones.body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'sin_conexion', 'No hay conexión. Revisa tu internet e intenta de nuevo.');
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && token) alExpirarSesion?.();
    throw new ApiError(r.status, datos.error ?? 'error', datos.mensaje ?? 'Algo salió mal. Intenta de nuevo.');
  }
  return datos as T;
}

export const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.');

// ------------------------------------------------------------------ tipos de la API

export type TipoCancha = 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'F11';

export interface FranjaLibre {
  inicio: string;
  precio: number;
  relampago: boolean;
}

export interface CanchaResumen {
  id: string;
  /** URLs relativas a la API (usa urlApi). */
  fotos: string[];
  nombre: string;
  tipo: TipoCancha;
  techada: boolean;
  precio_hora: number;
  complejo_id: string;
  complejo: string;
  direccion: string;
  km: number;
  calificacion: number | null;
  franjas: FranjaLibre[];
}

export interface CanchaDetalle {
  id: string;
  fotos: string[];
  nombre: string;
  tipo: TipoCancha;
  techada: boolean;
  precio_hora: number;
  duracion_min: number;
  complejo: string;
  direccion: string;
  ciudad: string;
  telefono: string | null;
  lat: number;
  lng: number;
  anticipo_pct: number;
  cancelacion_gratis_horas: number;
}

export interface Franja {
  inicio: string;
  fin: string;
  estado: 'libre' | 'relampago' | 'ocupada' | 'pasada' | 'partido_abierto';
  precio_lista: number;
  descuento_pct: number;
  precio: number;
  /** Solo en un partido abierto del complejo: los jugadores se apuntan sueltos. */
  partido: { id: string; aporte: number; cupos: number; aceptados: number } | null;
}

export type EstadoReserva = 'pendiente_pago' | 'confirmada' | 'cancelada' | 'expirada' | 'completada' | 'no_show';

export interface Reserva {
  id: string;
  /** Convocatoria viva de esta reserva, si el capitán pidió jugadores. */
  convocatoria_id?: string | null;
  codigo: string;
  cancha_id: string;
  estado: EstadoReserva;
  inicio: string;
  fin: string;
  precio_lista: number;
  descuento: number;
  precio_total: number;
  anticipo: number;
  pagado: number;
  saldo: number;
  expira_en: string | null;
  motivo_cancelacion: string | null;
  cancha: string;
  complejo: string;
  direccion?: string;
}

export type Posicion = 'arquero' | 'defensa' | 'mediocampista' | 'delantero';

export interface Usuario {
  id: string;
  nombre: string;
  telefono: string;
  es_admin?: boolean;
  numero_camiseta?: number | null;
  posicion?: Posicion | null;
  /** Relativa a la API (usa urlApi). Null si no tiene foto. */
  foto_url?: string | null;
  estadisticas?: Estadisticas;
}

export type Nivel = 'novato' | 'titular' | 'crack' | 'leyenda';

export interface Estadisticas {
  partidos: number;
  ausencias: number;
  asistencia_pct: number | null;
  fair_play: number | null;
  calificaciones: number;
  canchas: number;
  racha_semanas: number;
  nivel: Nivel;
  nivel_nombre: string;
  /** +10 por partido jugado, −20 por cada vez que no llegó. */
  puntos: number;
  /** faltan = puntos que le faltan para el siguiente nivel. */
  siguiente_nivel: { nombre: string; faltan: number } | null;
}

/** Datos de cromo de otro jugador. */
export interface JugadorMini {
  id: string;
  nombre: string;
  numero_camiseta: number | null;
  posicion: Posicion | null;
  foto_url: string | null;
}

export type EstadoEnConvocatoria = 'pendiente' | 'aceptado' | 'rechazado' | 'retirado' | 'creador' | null;

export interface Convocatoria {
  id: string;
  tipo: 'equipo' | 'complejo';
  cupos: number;
  posicion: Posicion | null;
  aporte: number;
  mensaje: string | null;
  estado: 'abierta' | 'completa' | 'cerrada';
  creador_id: string;
  reserva_id: string;
  inicio: string;
  fin: string;
  reserva_estado: EstadoReserva;
  cancha_id: string;
  cancha: string;
  tipo_cancha: TipoCancha;
  complejo: string;
  direccion: string;
  ciudad: string;
  lat: number;
  lng: number;
  aceptados: number;
  pendientes: number;
  creador: JugadorMini;
  km?: number;
  mi_estado: EstadoEnConvocatoria;
}

export interface ConvocatoriaDetalle extends Convocatoria {
  soy_creador: boolean;
  /** Celular del capitán o del complejo, solo si ya estás dentro. */
  contacto: string | null;
  /** Tu código de llegada (solo si te aceptaron). Se lo das a quien convocó al llegar. */
  mi_codigo: string | null;
  /** true = tu llegada quedó verificada; false = marcaron que no llegaste. */
  mi_asistencia: boolean | null;
  /** Si ahora se pueden recibir códigos de llegada (desde 1 h antes hasta 3 h después). */
  recibir_llegadas: boolean;
  jugadores: (JugadorMini & {
    estado: 'pendiente' | 'aceptado';
    /** true = llegó (código verificado), false = no llegó, null = sin verificar. */
    asistio: boolean | null;
    llego_en: string | null;
    calificacion: number | null;
    telefono: string | null;
    estadisticas: Estadisticas;
  })[];
}

/** Dirección completa de algo que sirve la API, como la foto del cromo. */
export const urlApi = (ruta: string) => API_URL + ruta;

// ------------------------------------------------------------------ modo dueño

/** Comisión de Cancheros por un partido abierto. */
export interface CobroPartido {
  id: string;
  asistentes: number;
  aporte: number;
  recaudado: number;
  comision_pct: number;
  valor: number;
  estado: 'pendiente' | 'pagado' | 'exonerado';
  referencia: string | null;
  complejo: string;
  cancha: string;
  inicio: string;
}

export interface CobrosDueno {
  pendientes: CobroPartido[];
  historial: CobroPartido[];
  total: number;
  pagar_a: { nequi: string; titular: string };
}

export interface ComplejoDueno {
  id: string;
  nombre: string;
  direccion: string;
  ciudad: string;
  telefono: string | null;
  aprobado: boolean;
  comision_pct: number;
  canchas: number;
}

export type EstadoFranja = 'libre' | 'ocupada' | 'en_pago' | 'relampago' | 'pasada';

export interface FranjaAgenda {
  inicio: string;
  fin: string;
  estado: EstadoFranja;
  precio: number;
  descuento_pct: number;
  oferta_id: string | null;
  reserva: {
    id: string;
    codigo: string;
    origen: 'app' | 'manual' | 'bloqueo';
    estado: EstadoReserva;
    cliente: string | null;
    pagado: number;
    convocatoria: { id: string; cupos: number; aceptados: number; estado: string; aporte: number } | null;
    /** Cómo le ha ido a quien reservó por la app: si suele llegar. */
    reputacion?: { partidos: number; ausencias: number; asistencia_pct: number | null; nivel_nombre: string; puntos: number } | null;
  } | null;
}

export interface CanchaAgenda {
  id: string;
  nombre: string;
  tipo: TipoCancha;
  franjas: FranjaAgenda[];
}

export interface ResumenDia {
  reservas_app: number;
  reservas_manuales: number;
  ingresos: number;
  comision: number;
  neto: number;
  ocupacion_pct: number;
}

export interface FotoCancha {
  id: string;
  url: string;
}

export interface CanchaDueno {
  id: string;
  nombre: string;
  fotos: FotoCancha[];
}

export interface ConfigApp {
  soporte_whatsapp: string | null;
  soporte_mensaje: string;
  terminos_url: string;
  privacidad_url: string;
  /** false = lanzamiento gratis: se reserva sin pagar en la app y no hay comisiones. */
  cobros_activos?: boolean;
}
