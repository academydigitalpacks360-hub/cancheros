/** $90.000 */
export const pesos = (n: number) => '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const dos = (n: number) => String(n).padStart(2, '0');

/** 19:00 (hora del teléfono) */
export const hora = (iso: string) => {
  const d = new Date(iso);
  return `${d.getHours()}:${dos(d.getMinutes())}`;
};

export const rango = (inicio: string, fin: string) => `${hora(inicio)}–${hora(fin)}`;

/** AAAA-MM-DD en la fecha local del teléfono. */
export const fechaLocal = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Hoy, Mañana o "vie 20". */
export function nombreDia(d: Date) {
  const hoy = new Date();
  const dias = Math.round((new Date(fechaLocal(d) + 'T12:00').getTime() - new Date(fechaLocal(hoy) + 'T12:00').getTime()) / 864e5);
  if (dias === 0) return 'Hoy';
  if (dias === 1) return 'Mañana';
  return `${DIAS[d.getDay()]} ${d.getDate()}`;
}

/** "Hoy, 19:00–20:00" o "vie 20 dic, 19:00–20:00" */
export function cuando(inicio: string, fin: string) {
  const d = new Date(inicio);
  const dia = nombreDia(d);
  return `${dia.length > 6 ? `${dia} ${MESES[d.getMonth()]}` : dia}, ${rango(inicio, fin)}`;
}

export const tipoLargo = (t: string) => `Fútbol ${t.slice(1)}`;
