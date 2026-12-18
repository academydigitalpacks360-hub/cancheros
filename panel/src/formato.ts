/** $90.000 */
export const pesos = (n: number) => '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

const dos = (n: number) => String(n).padStart(2, '0');

/** 19:00 en la hora del navegador. */
export const hora = (iso: string) => {
  const d = new Date(iso);
  return `${d.getHours()}:${dos(d.getMinutes())}`;
};

export const rango = (inicio: string, fin: string) => `${hora(inicio)}–${hora(fin)}`;

/** AAAA-MM-DD en la fecha local. */
export const fechaISO = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;

export const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** "Hoy, sábado 19 de diciembre" */
export function fechaLarga(d: Date) {
  const hoy = fechaISO(new Date());
  const manana = fechaISO(new Date(Date.now() + 864e5));
  const base = `${DIAS[d.getDay()].toLowerCase()} ${d.getDate()} de ${MESES[d.getMonth()]}`;
  const f = fechaISO(d);
  return f === hoy ? `Hoy, ${base}` : f === manana ? `Mañana, ${base}` : base[0].toUpperCase() + base.slice(1);
}

export const tipoLargo = (t: string) => `Fútbol ${t.slice(1)}`;
