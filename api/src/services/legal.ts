import { config } from '../config.js';

/**
 * Términos y condiciones y política de privacidad, como páginas web públicas.
 * Se sirven desde la API para que la app, el panel y las tiendas (Play Store pide
 * una URL de privacidad) usen la misma versión. Los datos del operador vienen de
 * variables de entorno (OPERADOR_NOMBRE, OPERADOR_NIT, CONTACTO_EMAIL, SOPORTE_WHATSAPP).
 */

const ACTUALIZADO = '30 de diciembre de 2026';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function contacto() {
  const { soporte, operador } = config;
  const partes = [
    `<b>${esc(operador.nombre)}</b>${operador.nit ? `, NIT/C.C. ${esc(operador.nit)}` : ''}, ${esc(operador.ciudad)}.`,
    soporte.email ? `Correo: <a href="mailto:${esc(soporte.email)}">${esc(soporte.email)}</a>.` : '',
    soporte.whatsapp ? `WhatsApp: <a href="https://wa.me/${soporte.whatsapp}">+${soporte.whatsapp}</a>.` : '',
    !soporte.email && !soporte.whatsapp ? 'También puedes escribirnos desde el botón de Soporte en la app.' : '',
  ];
  return partes.filter(Boolean).join(' ');
}

const TERMINOS = () => `
<h1>Términos y condiciones</h1>
<p class="fecha">Última actualización: ${ACTUALIZADO}</p>

<p>Estos términos regulan el uso de la aplicación y el panel web <b>Cancheros</b> (en adelante, "la plataforma"), operada por ${contacto()} Al crear tu cuenta y marcar la casilla de aceptación, declaras que leíste y aceptas estos términos y la <a href="/legal/privacidad">Política de privacidad</a>.</p>

<h2>1. Qué es Cancheros</h2>
<p>Cancheros es una plataforma que conecta a jugadores con complejos de canchas sintéticas. Los jugadores buscan canchas cercanas, ven horarios disponibles, reservan y pagan. Los dueños o administradores de complejos ("dueños") publican sus canchas, precios y horarios, y manejan su agenda.</p>
<p>Cancheros actúa como <b>intermediario</b>: no es propietario ni administrador de las canchas. El servicio deportivo lo presta el complejo, que es responsable del estado de sus instalaciones, de la seguridad dentro de ellas y del cumplimiento de las normas que le apliquen.</p>

<h2>2. Cuenta</h2>
<ul>
<li>Para usar la plataforma debes ser mayor de 18 años, o contar con la autorización de tus padres o representantes legales.</li>
<li>Entras con tu número de celular y un código que te enviamos. Eres responsable de lo que se haga desde tu cuenta; no compartas tus códigos.</li>
<li>La información que des (nombre, número, foto) debe ser real y no puede ser ofensiva ni infringir derechos de otras personas. Podemos retirar contenido o suspender cuentas que incumplan estos términos.</li>
</ul>

${config.cobrosActivos ? `<h2>3. Reservas y pagos (jugadores)</h2>
<ul>
<li>Al elegir una hora, esta se aparta por <b>10 minutos</b> mientras pagas. Si no completas el pago en ese tiempo, la hora se libera.</li>
<li>Según el complejo, pagas un <b>anticipo</b> (un porcentaje del precio) o el valor total. El saldo, si lo hay, se paga directamente en el complejo.</li>
<li>Los pagos se procesan por pasarelas de pago autorizadas (por ejemplo Mercado Pago o Wompi). Cancheros no guarda los datos de tus tarjetas.</li>
<li>Los precios incluyen los impuestos que correspondan, salvo que se indique lo contrario. Los descuentos "relámpago" son ofertas por tiempo limitado que publica el dueño.</li>
<li>Al llegar, muestra tu <b>código de reserva</b> en el complejo.</li>
</ul>

<h2>4. Cancelaciones y devoluciones</h2>
<ul>
<li>Cada complejo define un plazo de <b>cancelación gratuita</b> (por ejemplo, hasta 3 horas antes), que se muestra antes de pagar. Si cancelas dentro de ese plazo, te devolvemos lo que pagaste por la app.</li>
<li>Si cancelas fuera de ese plazo o no te presentas, el complejo puede conservar el anticipo.</li>
<li>Si el complejo cancela tu reserva, te devolvemos el <b>100 %</b> de lo que pagaste por la app.</li>
<li>Las devoluciones se hacen por el mismo medio de pago y sus tiempos dependen de la pasarela y del banco.</li>
<li>Esto no limita los derechos que te da el Estatuto del Consumidor (Ley 1480 de 2011).</li>
</ul>

<h2>5. Dueños de canchas</h2>
<ul>
<li>El dueño declara que tiene derecho a ofrecer las canchas que publica y que la información (dirección, ubicación, fotos, precios y horarios) es veraz y está al día.</li>
<li>Los complejos se publican después de una revisión de Cancheros, que puede rechazar o retirar publicaciones.</li>
<li>Por cada reserva pagada en la app, Cancheros cobra la <b>comisión</b> acordada con el complejo, que se ve en el panel. Las reservas que el dueño registra a mano (WhatsApp, teléfono) no pagan comisión.</li>
<li>En los <b>partidos abiertos</b>, Cancheros cobra al dueño la misma comisión sobre lo que pagaron los jugadores cuya llegada se verificó con su código (aporte × jugadores verificados). El cobro se genera unas horas después del partido y se paga por el medio que indica la app (por ejemplo, Nequi). Mientras haya un cobro pendiente, el dueño no puede abrir nuevos partidos abiertos.</li>
` : `<h2>3. Reservas (jugadores)</h2>
<ul>
<li>Por ahora reservar en Cancheros es <b>gratis</b>: no pagas nada en la app. La hora queda reservada de inmediato y el valor de la cancha se paga <b>directamente en el complejo</b>, por el medio que acepte el dueño.</li>
<li>Para que todos puedan jugar, puedes tener hasta <b>${config.maxReservasGratis} reservas</b> por jugar al mismo tiempo.</li>
<li>Los precios los fija cada complejo. Los descuentos "relámpago" son ofertas por tiempo limitado que publica el dueño.</li>
<li>Al llegar, muestra tu <b>código de reserva</b> en el complejo.</li>
</ul>

<h2>4. Cancelaciones, asistencia y puntos</h2>
<ul>
<li>Si no puedes ir, <b>cancela en la app</b> lo antes posible para que otro equipo pueda usar la hora. Cancelar no tiene costo.</li>
<li>El complejo marca en la app si llegaste o no. Cada partido jugado te suma <b>puntos</b> y cada vez que no llegas sin cancelar te resta, lo que puede bajarte de nivel. Los dueños ven tu asistencia cuando reservas.</li>
<li>Si no llegas a <b>${config.ausencias.max} partidos</b> que reservaste dentro de ${config.ausencias.dias} días, no podrás reservar por la app durante ${config.ausencias.dias} días contados desde la última falta.</li>
<li>Si crees que te marcaron mal, escríbenos desde Soporte y lo revisamos con el complejo.</li>
</ul>

<h2>5. Dueños de canchas</h2>
<ul>
<li>El dueño declara que tiene derecho a ofrecer las canchas que publica y que la información (dirección, ubicación, fotos, precios y horarios) es veraz y está al día.</li>
<li>Los complejos se publican después de una revisión de Cancheros, que puede rechazar o retirar publicaciones.</li>
<li>Durante el lanzamiento, usar Cancheros es <b>gratis</b> para el dueño: no hay comisiones por reservas ni por partidos abiertos. Si esto cambia, avisaremos con al menos 30 días de anticipación y el dueño podrá decidir si sigue.</li>
<li>El dueño se compromete a marcar de buena fe qué jugadores llegaron y cuáles no, porque eso afecta su reputación.</li>
`}<li>El dueño debe respetar las reservas hechas por la app. Si cancela una, el jugador recibe la devolución completa.</li>
<li>Las fotos que sube el dueño deben ser de sus propias canchas y no pueden mostrar a personas identificables sin su autorización. El dueño autoriza a Cancheros a mostrarlas en la plataforma.</li>
<li>El dueño trata los datos de los jugadores que recibe (nombre, celular) solo para atender la reserva, conforme a la Ley 1581 de 2012.</li>
</ul>

<h2>6. Convocatorias de jugadores</h2>
<ul>
<li>Quien tiene una reserva confirmada puede avisar que le faltan jugadores. Quien se postula queda en el partido cuando el capitán lo acepta. Los complejos pueden abrir "partidos abiertos" en horas libres, donde se entra al apuntarse.</li>
<li>El aporte de cada jugador lo define quien convoca y se paga <b>por fuera de la app</b> (efectivo, Nequi u otro medio) directamente al capitán o al complejo. Cancheros no recibe ni garantiza esos pagos.</li>
<li>Cuando quedas en un partido, la app te da un <b>código de llegada</b> de 4 números. Entrégaselo a quien convocó (el capitán o el complejo) cuando llegues y pagues tu aporte: así queda verificado que jugaste. No compartas tu código antes de llegar.</li>
<li>Solo los partidos verificados suman a tus estadísticas y a tu nivel. Si te apuntas y no puedes ir, retírate a tiempo desde la app: quien convoca puede marcar que no llegaste, lo que baja tu porcentaje de asistencia. Quien convoca también puede darte una calificación de fair play.</li>
</ul>

<h2>7. Uso correcto</h2>
<p>No está permitido: usar la plataforma para fines ilegales; acaparar horas sin intención de jugar; suplantar a otras personas; intentar acceder a cuentas o sistemas ajenos; ni publicar contenido ofensivo, falso o que infrinja derechos de terceros.</p>

<h2>8. Responsabilidad</h2>
<p>Cancheros procura que la plataforma funcione de forma continua y segura, pero puede tener interrupciones por mantenimiento o fallas ajenas. Cancheros no responde por lesiones, daños o pérdidas ocurridos dentro de los complejos ni por la calidad del servicio que presta cada complejo, sin perjuicio de las obligaciones que la ley le asigne como intermediario.</p>

<h2>9. Propiedad intelectual</h2>
<p>La marca, el diseño y el software de Cancheros pertenecen a su operador. Los cromos de jugador son un diseño propio de Cancheros; la foto sigue siendo de quien la sube.</p>

<h2>10. Cambios</h2>
<p>Podemos actualizar estos términos. Si los cambios son importantes, te avisaremos en la app antes de que apliquen.</p>

<h2>11. Ley aplicable y contacto</h2>
<p>Estos términos se rigen por las leyes de la República de Colombia. Para quejas, reclamos o dudas, escríbenos: ${contacto()}</p>
`;

const PRIVACIDAD = () => `
<h1>Política de privacidad y tratamiento de datos personales</h1>
<p class="fecha">Última actualización: ${ACTUALIZADO}</p>

<p>Esta política explica cómo Cancheros trata tus datos personales, en cumplimiento de la Ley 1581 de 2012, el Decreto 1377 de 2013 (incorporado en el Decreto 1074 de 2015) y demás normas de protección de datos en Colombia.</p>

<h2>1. Responsable del tratamiento</h2>
<p>${contacto()}</p>

<h2>2. Qué datos recogemos</h2>
<ul>
<li><b>De tu cuenta:</b> número de celular, nombre y, si los das, número de camiseta, posición de juego y foto para tu cromo.</li>
<li><b>Ubicación:</b> tu ubicación aproximada, solo si das el permiso, para mostrarte canchas cercanas y avisarte de descuentos relámpago cerca de ti. Si eres dueño, la ubicación del complejo que registras.</li>
<li><b>Reservas y pagos:</b> canchas, horas, valores, estado de los pagos y devoluciones. <b>No</b> guardamos los datos de tus tarjetas: los maneja directamente la pasarela de pago.</li>
<li><b>Dueños:</b> datos del complejo (nombre, dirección, teléfono), canchas, precios, horarios y fotos.</li>
<li><b>Datos técnicos:</b> registros básicos del servidor (fecha, hora, errores) para la seguridad y el funcionamiento del servicio.</li>
</ul>

<h2>3. Para qué los usamos</h2>
<ul>
<li>Crear y proteger tu cuenta, y enviarte el código de entrada.</li>
<li>Mostrarte canchas cercanas y gestionar tus reservas, pagos, cancelaciones y devoluciones.</li>
<li>Compartir con el complejo donde reservas tu nombre y el código de la reserva, para que te reciban.</li>
<li>Mostrar tu cromo (foto, nombre, número, posición y estadísticas de juego: partidos jugados, asistencia, fair play y nivel) dentro de la plataforma.</li>
<li>Avisarte de partidos cercanos que necesitan jugadores, según tu ubicación y tu posición.</li>
<li>Avisarte sobre tus reservas y, si lo permites, sobre ofertas relámpago cercanas.</li>
<li>Atender soporte, quejas y reclamos, prevenir fraudes y cumplir obligaciones legales y contables.</li>
</ul>
<p>No vendemos tus datos.</p>

<h2>4. Con quién los compartimos</h2>
<ul>
<li>Con el <b>complejo</b> donde reservas, solo lo necesario para la reserva.</li>
<li>En las <b>convocatorias</b> ("me faltan jugadores" o "partido abierto"): quien convoca ve el cromo de quienes se postulan. Cuando te aceptan, tu <b>número de celular</b> se comparte con quien convocó, y el suyo contigo, para coordinar el partido.</li>
<li>Con <b>proveedores</b> que nos ayudan a prestar el servicio: pasarelas de pago, servicios de mensajes de texto y servicios de alojamiento en la nube. Algunos pueden estar fuera de Colombia; en ese caso exigimos que protejan los datos con estándares adecuados.</li>
<li>Con <b>autoridades</b>, cuando la ley lo exija.</li>
</ul>

<h2>5. Tus derechos</h2>
<p>Como titular de los datos puedes: conocer, actualizar y rectificar tus datos; pedir prueba de la autorización que nos diste; saber cómo los usamos; revocar la autorización o pedir que los borremos, cuando no exista un deber legal o contractual de conservarlos; acceder gratis a ellos; y presentar quejas ante la <b>Superintendencia de Industria y Comercio</b> (SIC).</p>
<p>Puedes cambiar tu nombre, número, posición y foto en cualquier momento desde <b>Cuenta</b> en la app.</p>

<h2>6. Cómo ejercerlos</h2>
<p>Escríbenos por los canales de contacto indicados arriba, con tu nombre, tu número de celular registrado y lo que pides. Las <b>consultas</b> se responden en máximo 10 días hábiles y los <b>reclamos</b> en máximo 15 días hábiles, según la Ley 1581 de 2012.</p>

<h2>7. Cuánto tiempo los guardamos</h2>
<p>Mientras tengas tu cuenta y, después, el tiempo que exijan las normas contables, tributarias y de protección al consumidor. Los códigos de entrada se borran o invalidan a los pocos minutos.</p>

<h2>8. Seguridad</h2>
<p>Usamos conexiones cifradas (HTTPS), códigos de un solo uso para entrar y acceso restringido a la información. Ningún sistema es infalible; si ocurre un incidente que afecte tus datos, te avisaremos y lo reportaremos a la autoridad como exige la ley.</p>

<h2>9. Menores de edad</h2>
<p>Los menores de 18 años deben usar la plataforma con autorización de sus padres o representantes, quienes ejercen sus derechos sobre los datos.</p>

<h2>10. Cambios</h2>
<p>Si cambiamos esta política de forma importante, te avisaremos en la app. Al aceptar en el registro, nos das tu autorización previa, expresa e informada para tratar tus datos según esta política.</p>
`;

export function paginaLegal(doc: 'terminos' | 'privacidad') {
  const cuerpo = doc === 'terminos' ? TERMINOS() : PRIVACIDAD();
  const titulo = doc === 'terminos' ? 'Términos y condiciones' : 'Política de privacidad';
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${titulo} · Cancheros</title>
<style>
  :root { color-scheme: light dark; --verde: #13803f; }
  body { font: 17px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; margin: 0; background: #f6f7f3; color: #0e1f15; }
  @media (prefers-color-scheme: dark) { body { background: #08110b; color: #e9f2eb; } a { color: #5fd08b; } }
  header { background: var(--verde); color: #fff; padding: 14px 20px; font-weight: 800; letter-spacing: .5px; }
  main { max-width: 760px; margin: 0 auto; padding: 8px 20px 48px; }
  h1 { font-size: 30px; line-height: 1.2; margin: 24px 0 4px; }
  h2 { font-size: 20px; margin: 28px 0 6px; }
  .fecha { opacity: .7; margin-top: 0; }
  a { color: var(--verde); }
  li { margin: 6px 0; }
</style></head>
<body><header>CANCHEROS</header><main>${cuerpo}</main></body></html>`;
}
