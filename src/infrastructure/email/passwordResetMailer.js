const nodemailer = require('nodemailer');
const AppError = require('../../utils/AppError');

function configuration(env = process.env) {
  const unavailable = () => { throw new AppError(503, 'EMAIL_UNAVAILABLE', 'La recuperacion no esta disponible temporalmente.'); };
  if (!env.EMAIL_USER || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.EMAIL_USER) || !env.EMAIL_PASSWORD?.trim()) unavailable();
  let origin;
  try { origin = new URL(env.PASSWORD_RESET_ORIGIN); } catch { unavailable(); }
  if (origin.origin !== env.PASSWORD_RESET_ORIGIN || origin.username || origin.password ||
      !(origin.protocol === 'https:' || (env.NODE_ENV !== 'production' && origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)))) unavailable();
  return { origin: origin.origin, user: env.EMAIL_USER, password: env.EMAIL_PASSWORD.replace(/\s/g, '') };
}

async function sendEmail({ to, subject, text }) {
  const config = configuration();
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: config.user, pass: config.password },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    logger: false, debug: false, disableFileAccess: true, disableUrlAccess: true,
  });
  try {
    await transport.sendMail({
      from: { name: 'Plantopia', address: config.user }, to,
      subject, text,
    });
  } finally { transport.close(); }
}
const sendResetEmail = ({ to, url }) => sendEmail({ to, subject: 'Restablece tu contraseña de Plantopia', text: `Recibimos una solicitud para restablecer tu contraseña.\n\nAbre este enlace dentro de los próximos 30 minutos:\n${url}\n\nSolo se puede usar una vez. Si no solicitaste el cambio, ignora este correo; tu contraseña sigue igual.\n\nPlantopia` });
const sendVerificationEmail = ({ to, url }) => sendEmail({ to, subject: 'Confirma tu correo de Plantopia', text: `Confirma que este correo te pertenece.\n\nAbre el enlace y pulsa Confirmar correo dentro de las próximas 24 horas:\n${url}\n\nSolo se puede usar una vez. Si no creaste esta cuenta, ignora este mensaje.\n\nPlantopia` });
module.exports = { configuration, sendResetEmail, sendVerificationEmail };
