# App del jugador (Expo / React Native)

Una sola base de código para iOS, Android y web.

## Correrla

1. Levanta la API (ver el README principal) y déjala corriendo.
2. Configura la dirección de la API:
   ```bash
   cp .env.example .env
   ```
   En un celular físico, `localhost` no sirve: usa la IP de tu computador en la red, por ejemplo `EXPO_PUBLIC_API_URL=http://192.168.1.20:3000`.
3. Instala y arranca:
   ```bash
   npm install
   ```
   ```bash
   npx expo start
   ```
   Escanea el código QR con la app **Expo Go** en tu celular, o presiona `w` para abrirla en el navegador.

En desarrollo, la pantalla de entrada muestra el código de verificación, porque todavía no se envían SMS de verdad.

## Pantallas

| Archivo | Pantalla |
|---|---|
| `src/app/entrar.tsx` | Entrar con el celular y un código de 6 dígitos |
| `src/app/(tabs)/index.tsx` | Explorar canchas cerca, filtro por tipo y "Jugar ya" |
| `src/app/cancha/[id].tsx` | Detalle de la cancha, días y horarios con precio |
| `src/app/pagar/[id].tsx` | Cuenta regresiva del apartado, anticipo o total, medio de pago |
| `src/app/confirmada/[id].tsx` | Código de la reserva e invitación al equipo |
| `src/app/(tabs)/reservas.tsx` | Próximos partidos, historial y cancelación |
| `src/app/(tabs)/cuenta.tsx` | Datos de la cuenta y cerrar sesión |

El nombre de la app está en `src/lib/tema.ts` (`APP_NOMBRE`) y en `app.json`. Los colores y fuentes también están en `src/lib/tema.ts`.

## Publicar en las tiendas

Se hace con EAS (el servicio de Expo), sin necesidad de Xcode ni Android Studio:

```bash
npx eas-cli@latest build --platform all
```

Necesitas una cuenta de Expo, una cuenta de Apple Developer (USD 99 al año) y una de Google Play Console (USD 25, un solo pago).
