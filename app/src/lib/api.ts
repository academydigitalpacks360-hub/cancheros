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
  estado: 'libre' | 'relampago' | 'ocupada' | 'pasada';
  precio_lista: number;
  descuento_pct: number;
  precio: number;
}

export type EstadoReserva = 'pendiente_pago' | 'confirmada' | 'cancelada' | 'expirada' | 'completada' | 'no_show';

export interface Reserva {
  id: string;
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
}

/** Dirección completa de algo que sirve la API, como la foto del cromo. */
export const urlApi = (ruta: string) => API_URL + ruta;

// ------------------------------------------------------------------ modo dueño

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
  reserva: { id: string; codigo: string; origen: 'app' | 'manual' | 'bloqueo'; cliente: string | null; pagado: number } | null;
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
}
