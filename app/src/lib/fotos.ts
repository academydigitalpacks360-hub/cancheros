import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** Reduce la foto en JPEG para que suba rápido y pese poco (~100-200 KB). */
export async function prepararFoto(uri: string, ancho = 600) {
  const ctx = ImageManipulator.manipulate(uri).resize({ width: ancho });
  const img = await ctx.renderAsync();
  const r = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
  return { uri: r.uri, base64: r.base64 ?? '' };
}
