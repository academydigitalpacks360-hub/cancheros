/** Dirección de la API. Se configura con VITE_API_URL al construir el panel. */
const url = import.meta.env.VITE_API_URL || 'http://localhost:3000';
// Si la dirección viene sin https://, se lo ponemos.
export const API_URL = /^https?:\/\//.test(url) ? url : `https://${url}`;

const CLAVE = 'cancheros.panel.token';

export class ApiError extends Error {
  status: number;
  codigo: string;
  constructor(status: number, codigo: string, mensaje: string) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
  }
}

export const sesion = {
  leer: () => {
    try {
      return localStorage.getItem(CLAVE);
    } catch {
      return null;
    }
  },
  guardar: (t: string) => {
    try {
      localStorage.setItem(CLAVE, t);
    } catch {
      /* navegador sin almacenamiento: la sesión dura lo que dure la pestaña */
    }
  },
  borrar: () => {
    try {
      localStorage.removeItem(CLAVE);
    } catch {
      /* nada que borrar */
    }
  },
};

let alExpirar: () => void = () => {};
export const alCerrarSesion = (fn: () => void) => {
  alExpirar = fn;
};

export async function api<T>(ruta: string, opciones: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = sesion.leer();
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
    throw new ApiError(0, 'sin_conexion', 'No hay conexión con el servidor. Revisa tu internet.');
  }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && token) alExpirar();
    throw new ApiError(r.status, datos.error ?? 'error', datos.mensaje ?? 'Algo salió mal. Intenta de nuevo.');
  }
  return datos as T;
}

export const mensajeDe = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.');

// ------------------------------------------------------------------ tipos

export type TipoCancha = 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'F11';
export const TIPOS: TipoCancha[] = ['F5', 'F6', 'F7', 'F8', 'F9', 'F11'];

export interface Complejo {
  id: string;
  nombre: string;
  direccion: string;
  ciudad: string;
  telefono: string | null;
  aprobado: boolean;
  anticipo_pct: number;
  cancelacion_gratis_horas: number;
  comision_pct: number;
  canchas: number;
}

export interface Horario {
  dia_semana: number;
  abre: string;
  cierra: string;
}

export interface Cancha {
  id: string;
  nombre: string;
  tipo: TipoCancha;
  techada: boolean;
  precio_hora: number;
  duracion_min: number;
  activa: boolean;
  horarios: Horario[];
  fotos: { id: string; url: string }[];
}

export interface ConfigApp {
  soporte_whatsapp: string | null;
  soporte_mensaje: string;
  /** false = lanzamiento gratis: se reserva sin pagar en la app y no hay comisiones. */
  cobros_activos?: boolean;
}

export type EstadoFranja = 'libre' | 'relampago' | 'en_pago' | 'ocupada' | 'pasada';

export interface FranjaAgenda {
  inicio: string;
  fin: string;
  estado: EstadoFranja;
  precio: number;
  descuento_pct: number;
  oferta_id: string | null;
  reserva: { id: string; codigo: string; origen: 'app' | 'manual' | 'bloqueo'; cliente: string | null; pagado: number; convocatoria: { id: string; cupos: number; aceptados: number; aporte: number } | null;
    reputacion?: { partidos: number; ausencias: number; asistencia_pct: number | null; nivel_nombre: string; puntos: number } | null } | null;
}

export interface CanchaAgenda {
  id: string;
  nombre: string;
  tipo: TipoCancha;
  franjas: FranjaAgenda[];
}

export interface Resumen {
  franjas: number;
  ocupadas: number;
  reservas_app: number;
  reservas_manuales: number;
  ingresos: number;
  comision: number;
  neto: number;
  ocupacion_pct: number;
}

/** Comisión de partidos abiertos que el dueño debe (la paga por Nequi y la confirma un admin). */
export interface CobroPartido {
  id: string;
  asistentes: number;
  aporte: number;
  recaudado: number;
  comision_pct: number;
  valor: number;
  estado: 'pendiente' | 'pagado' | 'exonerado';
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
