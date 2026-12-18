export class AppError extends Error {
  constructor(public status: number, public codigo: string, mensaje: string) {
    super(mensaje);
  }
}

export const noEncontrado = (que: string) => new AppError(404, 'no_encontrado', `${que} no existe.`);
export const prohibido = () => new AppError(403, 'prohibido', 'No tienes permiso para esto.');
export const horarioOcupado = () =>
  new AppError(409, 'horario_ocupado', 'Ese horario ya no está disponible.');

/** Violación de la regla "dos reservas no se cruzan" (exclusion constraint). */
export const esCruce = (e: unknown) => (e as { code?: string })?.code === '23P01';
