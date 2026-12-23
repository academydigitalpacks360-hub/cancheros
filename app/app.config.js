// Completa app.json con lo que depende de archivos que no están en el repositorio.
// google-services.json (Firebase, para las notificaciones en Android) se sube en expo.dev
// como variable de tipo "archivo" llamada GOOGLE_SERVICES_JSON (entorno preview);
// EAS la entrega durante el build como la ruta al archivo. Sin ella, la app funciona
// igual pero no recibe notificaciones con la app cerrada.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const archivo = process.env.GOOGLE_SERVICES_JSON || './google-services.json';
  const existe = fs.existsSync(path.resolve(__dirname, archivo));
  return {
    ...config,
    android: { ...config.android, ...(existe ? { googleServicesFile: archivo } : {}) },
  };
};
